<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Controller;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Interfaces\ProviderDashboardInterface;
use App\Domain\Billing\Meter\CreditLineReader;
use App\Domain\Billing\Meter\Exception\BeforeTheFirstPeriod;
use App\Domain\Billing\Meter\Model\UsageReading;
use App\Domain\Billing\Meter\UsageReader;
use App\Domain\Billing\Model\CreditLine;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\SubscriptionChange;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\SubscriptionSource;
use App\Enum\SupportPermission;
use App\Enum\UsageKind;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Repository\InvoiceRepository;
use App\Repository\SubscriptionRepository;
use DateInterval;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Math;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** An organisation's billing for support (sc-3952), one read per card so a card fails alone; it writes nothing. An unknown organisation is a 404 carrying `organisation: unknown`, which only staff the access layer let through can reach. */
final readonly class SupportBillingController
{
    private const string PATH = '/api/support/organisations/{organisationId}/billing';
    private const int EVERY_INVOICE = 1000;
    private const int EVERY_CREDIT_LINE = 100000;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private InvoiceRepository $invoiceRepository,
        private PaymentProviderInterface $paymentProvider,
        private UsageReader $usageReader,
        private CreditLineReader $creditLineReader,
        private WaitingForCredits $waitingForCredits,
        private ProviderDashboardInterface $providerDashboard,
        private EnterpriseTrials $enterpriseTrials,
        private Security $security,
    ) {
    }

    #[Route(self::PATH, name: 'support_billing', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function organisation(string $organisationId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);

        $staff = $this->security->getUser();

        return new JsonResponse([
            'organisation' => ['id' => $organisation->getId()->toRfc4122(), 'name' => $organisation->getName()],
            'staff' => $staff instanceof User ? $staff->getName() : '',
        ]);
    }

    #[Route(self::PATH . '/subscription', name: 'support_billing_subscription', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function subscription(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $version = $subscription->getCatalogueVersion();

        return new JsonResponse([
            'plan' => $subscription->getPlan()->value,
            'status' => $subscription->getStatus()->value,
            'plansVersion' => ['name' => $version->getName(), 'effectiveFrom' => $version->getEffectiveFrom()->format(\DATE_ATOM)],
            'interval' => $subscription->getBillingInterval()?->value,
            'periodStart' => $subscription->getPeriodStart()->format(\DATE_ATOM),
            'periodEnd' => $subscription->getPeriodEnd()?->format(\DATE_ATOM),
            'source' => $subscription->getSource()->value,
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'history' => Vec\map($this->subscriptionRepository->findChangesOf($subscription), self::change(...)),
            'trial' => $this->enterpriseTrials->standing($subscription),
        ]);
    }

    #[Route(self::PATH . '/account', name: 'support_billing_account', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function account(string $organisationId): JsonResponse
    {
        $account = $this->subscriptionOf($organisationId)->getBillingAccount();

        return new JsonResponse([
            'currency' => $account->getCurrency(),
            'contactEmail' => $account->getContactEmail(),
            'organisations' => Vec\map($this->subscriptionRepository->findOn($account), static fn (Subscription $on): array => [
                'id' => $on->getOrganisation()->getId()->toRfc4122(),
                'name' => $on->getOrganisation()->getName(),
            ]),
        ]);
    }

    #[Route(self::PATH . '/rail', name: 'support_billing_rail', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function rail(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $subscriptionRef = $subscription->getExternalRef();

        return new JsonResponse([
            'source' => $subscription->getSource()->value,
            'customerRef' => $subscription->getBillingAccount()->getProviderCustomerRef(),
            'subscriptionRef' => $subscriptionRef,
            // The one link opens a subscription, so only a Paddle subscription has one (Decided, 11 Dec).
            'paddleUrl' => SubscriptionSource::Paddle === $subscription->getSource() && null !== $subscriptionRef
                ? $this->providerDashboard->subscriptionUrl($subscriptionRef)
                : null,
        ]);
    }

    #[Route(self::PATH . '/invoices', name: 'support_billing_invoices', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function invoices(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);

        return new JsonResponse([
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'invoices' => Vec\map(
                $this->invoiceRepository->findPageOf($subscription->getBillingAccount(), [], 0, self::EVERY_INVOICE),
                static fn (Invoice $invoice): array => [
                    'id' => $invoice->getId()->toRfc4122(),
                    'number' => $invoice->getNumber(),
                    'issuedAt' => $invoice->getIssuedAt()->format(\DATE_ATOM),
                    'total' => ['amount' => $invoice->getTotal(), 'currency' => $invoice->getCurrency()],
                    'status' => $invoice->getStatus()?->value,
                ],
            ),
        ]);
    }

    #[Route(self::PATH . '/invoices/{invoiceId}/pdf', name: 'support_billing_invoice_pdf', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function invoicePdf(string $organisationId, string $invoiceId): JsonResponse
    {
        $account = $this->subscriptionOf($organisationId)->getBillingAccount();
        $invoice = (Uuid::isValid($invoiceId) ? $this->invoiceRepository->findOneOf($account, Uuid::fromString($invoiceId)) : null)
            ?? throw ApiException::notFound('access.not_found');

        try {
            $url = $this->paymentProvider->invoicePdf($invoice->getProviderRef());
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }

        return new JsonResponse(['url' => $url]);
    }

    /** The meter for the current period and the last; storage is a gauge, its current figure the latest measurement and its last the last one taken in that period, null when none was (Decided, 11 Dec). */
    #[Route(self::PATH . '/usage', name: 'support_billing_usage', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function usage(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $id = $subscription->getOrganisation()->getId();
        $now = $this->usageReader->read($id);
        $before = $now->period->start->sub(new DateInterval('PT1S'));

        try {
            $last = $this->usageReader->read($id, $before);
        } catch (BeforeTheFirstPeriod) {
            $last = null;
        }

        $lastStored = null === $last ? null : $this->usageReader->storedIn($id, $last->period);

        return new JsonResponse([
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'current' => ['start' => $now->period->start->format(\DATE_ATOM), 'end' => $now->period->end->format(\DATE_ATOM)],
            'last' => [
                'start' => ($last?->period->start ?? $now->period->start->sub(new DateInterval('P1M')))->format(\DATE_ATOM),
                'end' => ($last?->period->end ?? $now->period->start)->format(\DATE_ATOM),
            ],
            'kinds' => Vec\map(UsageKind::cases(), static fn (UsageKind $kind): array => [
                'kind' => $kind->value,
                'now' => $now->of($kind)->used,
                'nowLimit' => self::limitOf($now, $kind),
                'last' => match (true) {
                    UsageKind::StorageBytes === $kind => $lastStored,
                    null === $last => 0,
                    default => $last->of($kind)->used,
                },
                'lastLimit' => null === $last ? self::limitOf($now, $kind) : self::limitOf($last, $kind),
            ]),
        ]);
    }

    #[Route(self::PATH . '/credits', name: 'support_billing_credits', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function credits(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $account = $subscription->getBillingAccount();
        $timeZone = $subscription->getOrganisation()->getTimezone();
        $lines = $this->creditLineReader->read($account->getId(), $timeZone, self::EVERY_CREDIT_LINE);

        return new JsonResponse([
            // Never below 0 on any screen (owner, 5 Dec, sc-3932 #127562).
            'balance' => Math\maxva(0, $account->getCreditBalance()),
            'timeZone' => $timeZone,
            'lines' => Vec\map($lines->lines, static fn (CreditLine $line): array => [
                'key' => $line->key,
                'kind' => $line->kind,
                'credits' => $line->credits,
                'at' => $line->at->format(\DATE_ATOM),
                'channel' => $line->channel,
                'units' => $line->units,
            ]),
        ]);
    }

    #[Route(self::PATH . '/held', name: 'support_billing_held', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function held(string $organisationId): JsonResponse
    {
        return new JsonResponse(['held' => $this->waitingForCredits->byEventIn($this->organisationOf($organisationId))]);
    }

    private static function limitOf(UsageReading $reading, UsageKind $kind): ?int
    {
        return match ($kind) {
            UsageKind::Sms, UsageKind::WhatsApp => null,
            default => $reading->of($kind)->included->amount,
        };
    }

    /** @return array{id: string, at: string, kind: string, from: ?string, to: ?string, agent: ?array{name: string, reason: string}} */
    private static function change(SubscriptionChange $change): array
    {
        $agent = Actor::Agent === $change->getActorType() ? $change->getActorLabel() : null;

        return [
            'id' => $change->getId()->toRfc4122(),
            'at' => $change->getOccurredAt()->format(\DATE_ATOM),
            'kind' => $change->getKind()->value,
            'from' => $change->getFromValue(),
            'to' => $change->getToValue(),
            'agent' => null === $agent ? null : ['name' => $agent, 'reason' => $change->getReason() ?? ''],
        ];
    }

    private function subscriptionOf(string $organisationId): Subscription
    {
        return $this->subscriptionRepository->findCurrentOf($this->organisationOf($organisationId)->getId());
    }

    private function organisationOf(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw new ApiException(ErrorCode::NotFound, 'access.not_found', members: ['organisation' => 'unknown']);
    }
}
