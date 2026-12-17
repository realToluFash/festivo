<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange\Controller;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\PlanChange\Contracts;
use App\Domain\Billing\PlanChange\Exception\PaymentRefused;
use App\Domain\Billing\PlanChange\PlanComparison;
use App\Domain\Billing\PlanChange\PlanEnquiries;
use App\Domain\Billing\PlanChange\ScheduledChanges;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Regions;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\BillingInterval;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\PlanSales;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Changing plan after seeing what changes (sc-3935), for billing.manage. No call here changes the plan itself: the provider's webhook does. */
#[InOrganisation(Permission::BillingManage)]
final readonly class PlanChangeController
{
    public const string YEARLY_ASKED = 'organisation.yearly_billing_asked';

    public function __construct(
        private Security $security,
        private SubscriptionRepository $subscriptionRepository,
        private Contracts $contracts,
        private PlanComparison $planComparison,
        private PlanEnquiries $planEnquiries,
        private ScheduledChanges $scheduledChanges,
        private PaymentProviderInterface $paymentProvider,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private CountryTable $countryTable,
        private Catalogue $catalogue,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/plans', name: 'orgs_billing_plans', methods: ['GET'])]
    public function compare(Request $request, string $organisationId): JsonResponse
    {
        $subscription = $this->subscription($organisationId);
        $this->requireNoContract($subscription);

        $country = Input::query($request, Type\shape(['country' => Type\optional(Type\string())]))['country'] ?? null;

        if (null !== $country && !Regions::isCountry($country)) {
            throw new ApiException(ErrorCode::BadRequest, 'validation.country_invalid');
        }

        return new JsonResponse($this->planComparison->read($subscription, $country));
    }

    #[Route('/api/orgs/{organisationId}/billing/enquiry', name: 'orgs_billing_enquiry', methods: ['POST'])]
    public function enquire(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape(['plan' => Type\backed_enum(Plan::class)]));
        $answer = $this->planEnquiries->send($this->subscription($organisationId), $body['plan'], $this->user());

        return new JsonResponse(['sent' => $answer['sent'], 'sentAt' => $answer['sentAt']->format(\DATE_ATOM)]);
    }

    #[Route(
        '/api/orgs/{organisationId}/billing/upgrade-preview',
        name: 'orgs_billing_upgrade_preview',
        methods: ['POST'],
    )]
    public function upgradePreview(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'plan' => Type\backed_enum(Plan::class),
            'interval' => Type\backed_enum(BillingInterval::class),
        ]));
        $subscription = $this->subscription($organisationId);
        $terms = $this->planComparison->termsOf($subscription, $body['plan']);

        if (PlanSales::SelfServe !== $terms->sales) {
            throw new ApiException(ErrorCode::PlanSoldByContract, 'billing.plan_sold_by_contract');
        }

        $currency = $subscription->getBillingAccount()->getCurrency();
        $price = $this->countryTable->planPrice($terms, $subscription->getBillingAccount()->getCountryCode(), $currency, $this->catalogue->inForce()) ?? throw new ApiException(
            ErrorCode::PlanNotPriced,
            'billing.plan_not_priced',
        );
        $due = $this->provider(fn (): int => $this->paymentProvider->checkoutPreview(
            $subscription,
            $body['plan'],
            $price,
            $body['interval'],
        ));

        return new JsonResponse([
            'due' => $due,
            'currency' => $currency,
            'nextPaymentAt' => $this->clock
                ->now()
                ->modify('+1 ' . $body['interval']->value)
                ->format(\DATE_ATOM),
        ]);
    }

    #[Route('/api/orgs/{organisationId}/billing/yearly', name: 'orgs_billing_yearly_preview', methods: ['GET'])]
    public function yearlyPreview(string $organisationId): JsonResponse
    {
        $subscription = $this->subscription($organisationId);
        $price = $this->yearlyPrice($subscription);
        $due = $this->provider(fn (): int => $this->paymentProvider->yearlyPreview(
            $subscription,
            $subscription->getPlan(),
            $price,
        ));

        return new JsonResponse([
            'price' => $price->yearly,
            'due' => $due,
            'currency' => $subscription->getBillingAccount()->getCurrency(),
            'nextPaymentAt' => $this->clock
                ->now()
                ->modify('+1 year')
                ->format(\DATE_ATOM),
        ]);
    }

    /** Charges the saved payment method, with no checkout; the plan is yearly once the webhook confirms the payment. */
    #[Route('/api/orgs/{organisationId}/billing/yearly', name: 'orgs_billing_yearly', methods: ['POST'])]
    public function switchToYearly(string $organisationId): Response
    {
        $subscription = $this->subscription($organisationId);
        $price = $this->yearlyPrice($subscription);

        try {
            $this->paymentProvider->switchToYearly($subscription, $subscription->getPlan(), $price);
        } catch (PaymentRefused $exception) {
            throw new ApiException(ErrorCode::PaymentRefused, 'billing.payment_refused', previous: $exception);
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        $this->auditor->record(
            self::YEARLY_ASKED,
            PlanChanger::SUBJECT,
            $subscription->getOrganisation()->getId(),
            Actor::User,
            $this->user()->getId(),
            null,
            [
                'plan' => [$subscription->getPlan()->value, $subscription->getPlan()->value],
            ],
        );
        $this->entityManager->flush();

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    /** Downgrade or Cancel plan: the plan stays until the period ends. */
    #[Route(
        '/api/orgs/{organisationId}/billing/scheduled-change',
        name: 'orgs_billing_schedule_change',
        methods: ['PUT'],
    )]
    public function scheduleChange(Request $request, string $organisationId): Response
    {
        $body = Input::body($request, Type\shape(['plan' => Type\backed_enum(Plan::class)]));
        $subscription = $this->subscription($organisationId);
        $this->requireChangeable($subscription);

        // Scheduling cancels at the provider, which can only end on Free.
        if (Plan::Free !== $body['plan'] || !$body['plan']->isBelow($subscription->getPlan())) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $this->scheduledChanges->schedule($subscription, $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    #[Route('/api/orgs/{organisationId}/billing/scheduled-change', name: 'orgs_billing_keep_plan', methods: ['DELETE'])]
    public function keepPlan(string $organisationId): Response
    {
        $this->scheduledChanges->undo($this->subscription($organisationId), $this->user());

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    private function subscription(string $organisationId): Subscription
    {
        return $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));
    }

    private function requireNoContract(Subscription $subscription): void
    {
        if ($this->contracts->covers($subscription)) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_on_contract');
        }
    }

    /** A paid self-serve plan with nothing already waiting: one change is pending at a time. */
    private function requireChangeable(Subscription $subscription): void
    {
        $this->requireNoContract($subscription);

        if (null !== $subscription->getScheduledPlan()) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_scheduled');
        }

        if (!$this->contracts->isSelfServe($subscription)) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }
    }

    private function yearlyPrice(Subscription $subscription): Price
    {
        $this->requireChangeable($subscription);

        if (BillingInterval::Month !== $subscription->getBillingInterval()) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $account = $subscription->getBillingAccount();
        $paid = $subscription->getPurchasedPrice();

        if (null !== $paid && $paid['country'] === $account->getCountryCode() && $paid['currency'] === $account->getCurrency()) {
            return new Price($paid['month'], $paid['year']);
        }

        $terms = $this->planComparison->termsOf($subscription, $subscription->getPlan());

        return $this->countryTable->planPrice($terms, $account->getCountryCode(), $account->getCurrency(), $this->catalogue->inForce())
            ?? throw new ApiException(ErrorCode::PlanNotPriced, 'billing.plan_not_priced');
    }

    /** @param callable(): int $call */
    private function provider(callable $call): int
    {
        try {
            return $call();
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated);
    }
}
