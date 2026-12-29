<?php

declare(strict_types=1);

namespace App\Domain\Billing\Support\Controller;

use App\Domain\Billing\Cancellation\CancellationLoader;
use App\Domain\Billing\Cancellation\CancellationRefunds;
use App\Domain\Billing\Cancellation\CancellationView;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Credits\CreditBackLines;
use App\Domain\Billing\Credits\CreditCorrections;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Interfaces\ProviderDashboardInterface;
use App\Domain\Billing\Meter\CreditLineReader;
use App\Domain\Billing\Meter\Exception\BeforeTheFirstPeriod;
use App\Domain\Billing\Meter\Model\UsageReading;
use App\Domain\Billing\Meter\UsageReader;
use App\Domain\Billing\Model\CreditLine;
use App\Domain\Billing\Refund\Interfaces\EuroRatesInterface;
use App\Domain\Billing\Refund\PaymentRefunds;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Entity\CreditCorrection;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Entity\PaymentRefund;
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
use App\Http\IdempotencyKey;
use App\Http\Input;
use App\Repository\CreditCorrectionRepository;
use App\Repository\InvoiceRepository;
use App\Repository\PaymentRefundRepository;
use App\Repository\SubscriptionRepository;
use DateInterval;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** An organisation's billing for support (sc-3952), one read per card so a card fails alone, the Credits card's grants and credit backs (sc-147455), and refunds of a payment (sc-147456). An unknown organisation is a 404 carrying `organisation: unknown` and the agent's name for the header, which only staff the access layer let through can reach. */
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
        private CreditCorrections $creditCorrections,
        private CreditBackLines $creditBackLines,
        private CreditCorrectionRepository $creditCorrectionRepository,
        private Catalogue $catalogue,
        private PaymentRefunds $paymentRefunds,
        private PaymentRefundRepository $paymentRefundRepository,
        private EuroRatesInterface $euroRates,
        private CancellationLoader $cancellationLoader,
        private CancellationRefunds $cancellationRefunds,
        private Security $security,
    ) {
    }

    #[Route(self::PATH, name: 'support_billing', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function organisation(string $organisationId): JsonResponse
    {
        $organisation = $this->organisationOf($organisationId);

        return new JsonResponse([
            'organisation' => ['id' => $organisation->getId()->toRfc4122(), 'name' => $organisation->getName()],
            'staff' => $this->staff()->getName(),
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

        $account = $subscription->getBillingAccount();
        $invoices = $this->invoiceRepository->findPageOf($account, [], 0, self::EVERY_INVOICE);
        $shown = $this->paymentRefundRepository->findShownOn($account);
        $staff = $this->staff();
        $book = $this->cancellationLoader->of($subscription->getOrganisation());
        $cancellations = $this->cancellationRefunds->idsOn($invoices);
        $currencies = Vec\unique(Vec\map($invoices, static fn (Invoice $invoice): string => $invoice->getCurrency()));

        return new JsonResponse([
            'timeZone' => $subscription->getOrganisation()->getTimezone(),
            'invoices' => Vec\map($invoices, static function (Invoice $invoice) use ($shown, $book, $cancellations): array {
                $refund = $shown[$invoice->getId()->toRfc4122()] ?? null;

                return [
                    'id' => $invoice->getId()->toRfc4122(),
                    'number' => $invoice->getNumber(),
                    'issuedAt' => $invoice->getIssuedAt()->format(\DATE_ATOM),
                    'total' => ['amount' => $invoice->getTotal(), 'currency' => $invoice->getCurrency()],
                    'status' => $invoice->getStatus()?->value,
                    'refunded' => $invoice->getRefunded(),
                    'refund' => null === $refund ? null : ['id' => $refund->getId()->toRfc4122(), 'status' => $refund->getStatus()->value, 'amount' => $refund->getAmount()],
                    'cancellationId' => $cancellations[$invoice->getId()->toRfc4122()] ?? null,
                    'notice' => CancellationView::notice($book, $invoice->getId()->toRfc4122()),
                ];
            }),
            // Above USD 100 a refund waits for a second agent: what each currency listed may be at most and still be asked at once, null when every one waits.
            'refundAtOnceUpTo' => Vec\map($currencies, fn (string $currency): array => ['currency' => $currency, 'amount' => $this->paymentRefunds->atOnceUpTo($currency)]),
            'refundApprovalAboveUsd' => $this->paymentRefunds->approvalAboveUsdCents(),
            'refundRateDay' => $this->euroRates->latest()?->day->format('Y-m-d'),
            'awaitingRefunds' => Vec\map($this->paymentRefundRepository->findAwaitingOn($account), static fn (PaymentRefund $refund): array => [
                'id' => $refund->getId()->toRfc4122(),
                'invoiceId' => $refund->getInvoice()->getId()->toRfc4122(),
                'number' => $refund->getInvoice()->getNumber(),
                'amount' => $refund->getAmount(),
                'currency' => $refund->getCurrency(),
                'usdCents' => 'USD' === $refund->getCurrency() ? null : $refund->getUsdCents(),
                'rateDay' => $refund->getRateDay()?->format('Y-m-d'),
                'askedBy' => $refund->getAskedByName(),
                'askedAt' => $refund->getAskedAt()->format(\DATE_ATOM),
                'reason' => $refund->getReason(),
                'mine' => $refund->isAskedBy($staff),
            ]),
        ]);
    }

    /** Asked of Paddle at once, or saved to await a second agent above the catalogue's USD 100 (sc-147456). With an Idempotency-Key, the same ask sent again is answered as it was, and Paddle is not asked twice; `unheard` is true while Paddle's answer is not known (sc-166197). */
    #[Route(self::PATH . '/invoices/{invoiceId}/refunds', name: 'support_billing_refund', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function refund(Request $request, string $organisationId, string $invoiceId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $body = Input::body($request, Type\shape(['how' => Type\union(Type\literal_scalar('full'), Type\literal_scalar('part')), 'amount' => Type\optional(Type\string()), 'reason' => Type\string(), 'cancellationId' => Type\optional(Type\nullable(Type\string()))]));

        $sent = '' === Str\trim($request->headers->get('Idempotency-Key') ?? '') ? null : IdempotencyKey::sent($request, PaymentRefund::ASK_KEY_MAXIMUM, 'refund.idempotency_key_long');

        return self::refunded($this->paymentRefunds->ask($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $invoiceId, 'full' === $body['how'], $body['amount'] ?? '', $body['reason'], $sent, Iter\contains_key($body, 'cancellationId') ? $body['cancellationId'] ?? null : false));
    }

    #[Route(self::PATH . '/refunds/{refundId}/approve', name: 'support_billing_refund_approve', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function approveRefund(string $organisationId, string $refundId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);

        return self::refunded($this->paymentRefunds->approve($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $refundId));
    }

    #[Route(self::PATH . '/refunds/{refundId}/decline', name: 'support_billing_refund_decline', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function declineRefund(Request $request, string $organisationId, string $refundId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $body = Input::body($request, Type\shape(['reason' => Type\string()]));

        return self::refunded($this->paymentRefunds->decline($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $refundId, $body['reason']));
    }

    #[Route(self::PATH . '/refunds/{refundId}/withdraw', name: 'support_billing_refund_withdraw', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function withdrawRefund(string $organisationId, string $refundId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);

        return self::refunded($this->paymentRefunds->withdraw($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $refundId));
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
            'kinds' => Vec\map(Vec\filter(UsageKind::cases(), static fn (UsageKind $kind): bool => null !== $kind->limit()), static fn (UsageKind $kind): array => [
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

    /** The ledger as the customer's Credits card groups it, each WhatsApp and SMS use line with what is left to credit back, each credit back naming its line, and what waits for a second agent. */
    #[Route(self::PATH . '/credits', name: 'support_billing_credits', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function credits(string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $account = $subscription->getBillingAccount();
        $timeZone = $subscription->getOrganisation()->getTimezone();
        $lines = $this->creditLineReader->read($account->getId(), $timeZone, self::EVERY_CREDIT_LINE);
        $returnedByLine = $this->creditBackLines->returned($account->getId(), $timeZone);
        $corrected = $this->creditCorrectionRepository->linesCorrectedOn($account);
        $awaiting = $this->creditCorrectionRepository->findAwaitingOn($account);
        $staff = $this->staff();

        return new JsonResponse([
            // Never below 0 on any screen (owner, 5 Dec, sc-3932 #127562).
            'balance' => Math\maxva(0, $account->getCreditBalance()),
            'timeZone' => $timeZone,
            'approvalAbove' => $this->catalogue->unitCosts()->supportApprovalAbove,
            'lines' => Vec\map($lines->lines, static function (CreditLine $line) use ($returnedByLine, $corrected): array {
                $creditBack = null;
                if (null !== CreditBackLines::named($line->key)) {
                    $used = -$line->credits;
                    $returned = Math\minva($used, $returnedByLine[$line->key] ?? 0);
                    $creditBack = ['used' => $used, 'returned' => $returned, 'left' => $used - $returned];
                }

                return [
                    'key' => $line->key,
                    'kind' => $line->kind,
                    'credits' => $line->credits,
                    'at' => $line->at->format(\DATE_ATOM),
                    'channel' => $line->channel,
                    'units' => $line->units,
                    'creditBack' => $creditBack,
                    'corrects' => $corrected[$line->key] ?? null,
                ];
            }),
            'awaiting' => Vec\map($awaiting, static fn (CreditCorrection $correction): array => [
                'id' => $correction->getId()->toRfc4122(),
                'kind' => $correction->getKind()->value,
                'credits' => $correction->getCredits(),
                'line' => self::lineOf($correction),
                'askedBy' => $correction->getAskedByName(),
                'askedAt' => $correction->getAskedAt()->format(\DATE_ATOM),
                'reason' => $correction->getReason(),
                'mine' => $correction->isAskedBy($staff),
            ]),
        ]);
    }

    #[Route(self::PATH . '/credits/grants', name: 'support_billing_credits_grant', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function grant(Request $request, string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $body = Input::body($request, Type\shape(['credits' => Type\string(), 'reason' => Type\string()]));

        return $this->corrected($this->creditCorrections->grant($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $body['credits'], $body['reason'], $request->getLocale()));
    }

    #[Route(self::PATH . '/credits/credit-backs', name: 'support_billing_credits_credit_back', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function creditBack(Request $request, string $organisationId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $body = Input::body($request, Type\shape(['line' => Type\string(), 'credits' => Type\string(), 'reason' => Type\string()]));

        return $this->corrected($this->creditCorrections->creditBack($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $body['line'], $body['credits'], $body['reason'], $request->getLocale()));
    }

    #[Route(self::PATH . '/credits/corrections/{correctionId}/approve', name: 'support_billing_credits_approve', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function approve(string $organisationId, string $correctionId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);

        return $this->corrected($this->creditCorrections->approve($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $correctionId));
    }

    #[Route(self::PATH . '/credits/corrections/{correctionId}/decline', name: 'support_billing_credits_decline', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function decline(Request $request, string $organisationId, string $correctionId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);
        $body = Input::body($request, Type\shape(['reason' => Type\string()]));

        return $this->corrected($this->creditCorrections->decline($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $correctionId, $body['reason']));
    }

    #[Route(self::PATH . '/credits/corrections/{correctionId}/withdraw', name: 'support_billing_credits_withdraw', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function withdraw(string $organisationId, string $correctionId): JsonResponse
    {
        $subscription = $this->subscriptionOf($organisationId);

        return $this->corrected($this->creditCorrections->withdraw($subscription->getOrganisation(), $subscription->getBillingAccount(), $this->staff(), $correctionId));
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

    /** What happened to it and the balance after, read again past the ledger's trigger. */
    private function corrected(CreditCorrection $correction): JsonResponse
    {
        $account = $correction->getBillingAccount();
        $this->entityManager->refresh($account);

        return new JsonResponse([
            'id' => $correction->getId()->toRfc4122(),
            'status' => $correction->getStatus()->value,
            'credits' => $correction->getCredits(),
            'balance' => Math\maxva(0, $account->getCreditBalance()),
        ]);
    }

    private static function refunded(PaymentRefund $refund): JsonResponse
    {
        return new JsonResponse([
            'id' => $refund->getId()->toRfc4122(),
            'status' => $refund->getStatus()->value,
            'amount' => $refund->getAmount(),
            'currency' => $refund->getCurrency(),
            'number' => $refund->getInvoice()->getNumber(),
            'unheard' => $refund->isUnheard(),
        ]);
    }

    /** @return ?array{channel: string, date: string, units: int} */
    private static function lineOf(CreditCorrection $correction): ?array
    {
        $channel = $correction->getChannel();
        $date = $correction->getLineDate();

        return null === $channel || null === $date ? null : ['channel' => $channel->value, 'date' => $date->format('Y-m-d'), 'units' => $correction->getLineUnits() ?? 0];
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }

    private function subscriptionOf(string $organisationId): Subscription
    {
        return $this->subscriptionRepository->findCurrentOf($this->organisationOf($organisationId)->getId());
    }

    private function organisationOf(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw new ApiException(ErrorCode::NotFound, 'access.not_found', members: ['organisation' => 'unknown', 'staff' => $this->staff()->getName()]);
    }
}
