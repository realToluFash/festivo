<?php

declare(strict_types=1);

namespace App\Domain\Billing\Controller;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\PlanChange\Contracts;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\BillingInterval;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\PlanSales;
use App\Enum\SubscriptionStatus;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** The provider's hosted pages (sc-3933): the price is the catalogue's, never the browser's, and only the provider's word changes the subscription. */
final readonly class CheckoutController
{
    public const string UPGRADE_ASKED = 'organisation.upgrade_asked';

    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private Catalogue $catalogue,
        private PaymentProviderInterface $paymentProvider,
        private Contracts $contracts,
        private Security $security,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private CountryTable $countryTable,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/checkout', name: 'orgs_billing_checkout', methods: ['POST'])]
    #[InOrganisation(Permission::BillingManage)]
    public function checkout(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'plan' => Type\backed_enum(Plan::class),
            'interval' => Type\backed_enum(BillingInterval::class),
        ]));
        $subscription = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));

        if (!$this->countryTable->of($subscription->getBillingAccount()->getCountryCode())->sold) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_not_sold_here');
        }

        // A contract or a trial is refused as such, whatever the catalogue says of how the plan asked for is sold (sc-147457).
        if ($this->contracts->covers($subscription)) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $catalogue = $this->catalogue->inForce();
        $target = $body['plan'];

        if (!Iter\contains($catalogue->plans(), $target)
            || Plan::Free === $target
            || (Plan::Enterprise !== $target && Plan::Free !== $subscription->getPlan())
        ) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $terms = $catalogue->plan($target);
        $account = $subscription->getBillingAccount();
        $price = $this->countryTable->planPrice($terms, $account->getCountryCode(), $account->getCurrency());

        if (PlanSales::SelfServe !== $terms->sales) {
            throw new ApiException(ErrorCode::PlanSoldByContract, 'billing.plan_sold_by_contract');
        }

        if (null === $price) {
            throw new ApiException(ErrorCode::PlanNotPriced, 'billing.plan_not_priced');
        }

        if (null !== $subscription->getScheduledPlan()) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_scheduled');
        }

        // A checkout starts a subscription: one already billed is changed in place, or it would be billed twice (sc-3935).
        if (null !== $subscription->getUnconfirmedPurchase() || ($this->contracts->isSelfServe($subscription) && SubscriptionStatus::Cancelled !== $subscription->getStatus())) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.plan_change_unavailable');
        }

        $transactionId = $this->provider(fn (): string => $this->paymentProvider->checkout($subscription, $body['plan'], $price, $body['interval']));
        $user = $this->security->getUser();
        $this->auditor->record(self::UPGRADE_ASKED, PlanChanger::SUBJECT, Uuid::fromString($organisationId), Actor::User, $user instanceof User ? $user->getId() : null, null, [
            'plan' => [$subscription->getPlan()->value, $body['plan']->value],
        ]);
        $this->entityManager->flush();

        return new JsonResponse(['checkout' => ['transactionId' => $transactionId]], Response::HTTP_CREATED);
    }

    #[Route('/api/orgs/{organisationId}/billing/payment-method', name: 'orgs_billing_payment_method', methods: ['POST'])]
    #[InOrganisation(Permission::BillingManage)]
    public function paymentMethod(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));

        if (null === $subscription->getExternalRef()) {
            throw new ApiException(ErrorCode::NothingPaidThroughProvider, 'billing.nothing_paid_through_provider');
        }

        // A paused subscription takes no new payment method (Paddle, "Update payment details"): resumed, it bills a new period, and a failed charge leaves it past due with that charge for the new method to pay. It stays read-only until a payment completes (`ProviderStates`).
        if (SubscriptionStatus::ReadOnly === $subscription->getStatus()) {
            $this->provider(fn () => $this->paymentProvider->resume($subscription));
        }

        return new JsonResponse(
            ['checkout' => ['transactionId' => $this->provider(fn (): string => $this->paymentProvider->paymentMethodUpdate($subscription))]],
            Response::HTTP_CREATED,
        );
    }

    /**
     * @template T
     *
     * @param callable(): T $call
     *
     * @return T
     */
    private function provider(callable $call): mixed
    {
        try {
            return $call();
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }
    }
}
