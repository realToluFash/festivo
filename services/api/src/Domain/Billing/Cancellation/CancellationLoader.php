<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Domain\Billing\Tax\CountryTable;
use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Organisation;
use App\Entity\PaymentAdjustment;
use App\Entity\PaymentRefund;
use App\Entity\SupportCancellation;
use App\Enum\InvoiceStatus;
use App\Enum\PaymentRefundStatus;
use App\Enum\Plan;
use App\Repository\InvoiceRepository;
use App\Repository\NoticeEvidenceRepository;
use App\Repository\PaymentAdjustmentRepository;
use App\Repository\PaymentRefundRepository;
use App\Repository\SubscriptionEndRepository;
use App\Repository\SupportCancellationRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** Reads one organisation's cancellations, plan payments and notice evidence into a CancellationBook.
 *  @phpstan-import-type Answer from CancellationBook
 *  @phpstan-import-type Asked from CancellationBook
 *  @phpstan-import-type End from CancellationBook
 *  @phpstan-import-type Notice from CancellationBook
 *  @phpstan-import-type Payment from CancellationBook
 *  @phpstan-import-type Purchase from CancellationBook
 *  @phpstan-import-type Record from CancellationBook */
final readonly class CancellationLoader
{
    private const string RENEWAL = 'subscription_recurring';

    private const string PLAN_CHANGE = 'subscription_update';

    public function __construct(
        private SupportCancellationRepository $supportCancellationRepository,
        private InvoiceRepository $invoiceRepository,
        private PaymentRefundRepository $paymentRefundRepository,
        private PaymentAdjustmentRepository $paymentAdjustmentRepository,
        private NoticeEvidenceRepository $noticeEvidenceRepository,
        private SubscriptionEndRepository $subscriptionEndRepository,
        private ClockInterface $clock,
        /** The first day of payments Paddle's written confirmation covers, once Legal records it on sc-134204; empty until then. */
        #[Autowire(param: 'app.retained_share_from')]
        private string $retainedShareFrom,
    ) {
    }

    public function hasCases(Organisation $organisation): bool
    {
        return 0 < $this->supportCancellationRepository->count(['organisation' => $organisation]);
    }

    public function of(Organisation $organisation): CancellationBook
    {
        $cases = $this->supportCancellationRepository->findOf($organisation);
        $invoices = $this->invoicesOf($organisation, $cases);
        $ids = Vec\map($invoices, static fn (Invoice $invoice): string => $invoice->getId()->toRfc4122());
        $refunds = Dict\group_by([] === $invoices ? [] : $this->paymentRefundRepository->findBy(['invoice' => $invoices], ['askedAt' => 'ASC']), static fn (PaymentRefund $refund): string => $refund->getInvoice()->getId()->toRfc4122());
        $adjustments = Dict\group_by([] === $invoices ? [] : $this->paymentAdjustmentRepository->findBy(['invoice' => $invoices], ['answeredAt' => 'ASC']), static fn (PaymentAdjustment $adjustment): string => $adjustment->getInvoice()->getId()->toRfc4122());
        $purchases = Vec\map($invoices, static fn (Invoice $invoice): array => self::purchase($invoice, $invoices, $organisation));
        $payments = Vec\map($invoices, static fn (Invoice $invoice): array => self::payment($invoice, $refunds[$invoice->getId()->toRfc4122()] ?? [], $adjustments[$invoice->getId()->toRfc4122()] ?? []));

        return new CancellationBook(
            Vec\map($cases, self::cancellation(...)),
            Dict\associate($ids, $purchases),
            Dict\associate($ids, $payments),
            Dict\map(
                Dict\group_by($this->noticeEvidenceRepository->findOf($organisation), static fn (NoticeEvidence $entry): string => $entry->getInvoice()->getId()->toRfc4122()),
                static fn (array $entries): array => Vec\map($entries, self::notice(...)),
            ),
            $this->endsOf($invoices),
            '' === $this->retainedShareFrom ? null : $this->retainedShareFrom,
            SentTime::utc($this->clock->now()),
        );
    }

    /** @param list<SupportCancellation> $cases
     *
     *  @return list<Invoice> */
    private function invoicesOf(Organisation $organisation, array $cases): array
    {
        $onCases = Vec\map($cases, static fn (SupportCancellation $case): string => $case->getInvoice()->getId()->toRfc4122());

        return Vec\filter(
            $this->invoiceRepository->findBy(['organisation' => $organisation], ['issuedAt' => 'DESC', 'id' => 'DESC']),
            static fn (Invoice $invoice): bool => Iter\contains($onCases, $invoice->getId()->toRfc4122())
                || (!$invoice->isContract()
                    && $invoice->getTotal() > 0
                    && Iter\contains([Plan::Solo, Plan::Agency], $invoice->getPlan())
                    && Iter\contains([InvoiceStatus::Paid, InvoiceStatus::Refunded], $invoice->getStatus())),
        );
    }

    private static function cancellation(SupportCancellation $case): Cancellation
    {
        /** @var Record $record only this feature writes it, in this shape */
        $record = $case->getRecord();

        return new Cancellation($case->getId()->toRfc4122(), $case->getInvoice()->getId()->toRfc4122(), $case->getMovedTo()?->getId()->toRfc4122(), $record);
    }

    /** @return Notice */
    private static function notice(NoticeEvidence $entry): array
    {
        return [
            'id' => $entry->getId()->toRfc4122(),
            'kind' => $entry->getKind(),
            'on' => $entry->getOnDay()?->format('Y-m-d'),
            'source' => $entry->getSource(),
            'dated' => $entry->getDated()->format('Y-m-d'),
            'at' => SentTime::utc($entry->getEnteredAt()),
            'by' => $entry->getAgentName(),
            'corrects' => $entry->getCorrects()?->getId()->toRfc4122(),
            'wrong' => $entry->getWrongBecause(),
        ];
    }

    /** @param list<Invoice> $all
     *  @return Purchase */
    private static function purchase(Invoice $invoice, array $all, Organisation $organisation): array
    {
        $paidAt = self::paidAt($invoice);
        $starts = $invoice->getPeriodStartsAt();
        $to = $invoice->getPeriodEndsAt();
        $country = $invoice->getPurchaseCountry() ?? $invoice->getBillingAccount()->getCountryCode();
        $where = match (true) {
            'GB' === $country => 'uk',
            'NG' === $country => 'nigeria',
            Iter\contains(CountryTable::EEA, $country) => 'eea',
            default => 'elsewhere',
        };
        $zone = self::calendar($where, $country, ($invoice->getPurchaseZone() ?: $organisation->getTimezone()) ?: 'UTC', $paidAt);
        $same = Vec\filter($all, static fn (Invoice $one): bool => $one !== $invoice && null !== $invoice->getSubscriptionRef() && $one->getSubscriptionRef() === $invoice->getSubscriptionRef());
        $issued = $invoice->getIssuedAt();
        $day = static fn (?DateTimeImmutable $at): ?string => $at?->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d');

        return [
            'invoiceId' => $invoice->getId()->toRfc4122(),
            'number' => $invoice->getNumber(),
            'transaction' => $invoice->getProviderRef(),
            'subscription' => $invoice->getSubscriptionRef(),
            'plan' => Plan::Agency === $invoice->getPlan() ? 'agency' : 'solo',
            'interval' => 'year' === $invoice->getBillingInterval()?->value ? 'year' : 'month',
            'issued' => $issued->format('Y-m-d'),
            'day' => SentTime::dayIn(SentTime::utc($issued > $paidAt ? $issued : $paidAt), $zone),
            'from' => $day($starts),
            'to' => $day($to),
            'startsAt' => null === $starts ? null : SentTime::utc($starts),
            'paidAt' => SentTime::utc($paidAt),
            'country' => $country,
            'where' => $where,
            'zone' => $zone,
            // One recorded before Paddle's reason was kept is a renewal when its subscription had an earlier payment.
            'renewal' => self::RENEWAL === $invoice->getOrigin()
                || (null === $invoice->getOrigin() && Iter\any($same, static fn (Invoice $one): bool => self::paidAt($one) < $paidAt)),
            'planChanged' => self::PLAN_CHANGE === $invoice->getOrigin()
                || Iter\any($same, static fn (Invoice $one): bool => self::PLAN_CHANGE === $one->getOrigin() && self::paidAt($one) >= $paidAt && (null === $to || self::paidAt($one) < $to)),
        ];
    }

    private static function paidAt(Invoice $invoice): DateTimeImmutable
    {
        return $invoice->getPaidAt() ?? $invoice->getIssuedAt();
    }

    /** London in the UK, the buyer's country in the EU and EEA, the organisation's zone at purchase anywhere else (Legal on sc-134204). A country with several zones takes the organisation's when that is one of them, or else the one furthest west, where a day ends last.
     * @param non-empty-string $organisationZone
     *
     *  @return non-empty-string */
    private static function calendar(string $where, string $country, string $organisationZone, DateTimeImmutable $at): string
    {
        if ('uk' === $where) {
            return 'Europe/London';
        }

        $zones = 'eea' === $where && '' !== $country ? DateTimeZone::listIdentifiers(DateTimeZone::PER_COUNTRY, $country) : [];

        if ([] === $zones || Iter\contains($zones, $organisationZone)) {
            return $organisationZone;
        }

        return Vec\sort_by($zones, static fn (string $zone): int => new DateTimeZone($zone)->getOffset($at))[0];
    }

    /** @param list<PaymentRefund> $refunds
     * @param list<PaymentAdjustment> $adjustments
     *
     *  @return Payment */
    private static function payment(Invoice $invoice, array $refunds, array $adjustments): array
    {
        $open = null;
        $answers = [];
        $byRef = Dict\reindex($adjustments, static fn (PaymentAdjustment $adjustment): string => $adjustment->getAdjustmentRef());

        foreach ($refunds as $refund) {
            $ref = $refund->getAdjustmentRef();
            // Paddle's webhook can come before its answer to the request, and is then first kept as an adjustment of its own.
            $twin = null === $ref ? null : $byRef[$ref] ?? null;

            if (null !== $ref) {
                unset($byRef[$ref]);
            }

            $look = match ($refund->getStatus()) {
                PaymentRefundStatus::Awaiting => 'awaiting',
                PaymentRefundStatus::Requested => match ($twin?->isRefunded()) {
                    null => 'requested',
                    true => 'refunded',
                    false => 'declined',
                },
                PaymentRefundStatus::Refunded => 'refunded',
                PaymentRefundStatus::Rejected => 'declined',
                PaymentRefundStatus::Unmade => 'unmade',
                PaymentRefundStatus::Declined, PaymentRefundStatus::Withdrawn => null,
            };
            $forCase = ($refund->getCancellation() ?? $twin?->getCancellation())?->getId()->toRfc4122();

            if (null === $look) {
                continue;
            }

            if ('awaiting' === $look || 'requested' === $look) {
                $open = ['id' => $refund->getId()->toRfc4122(), 'look' => $look, 'cents' => $refund->getAmount(), 'forCase' => $forCase];

                continue;
            }

            $answers[] = [
                'id' => $refund->getId()->toRfc4122(),
                'look' => $look,
                'cents' => $refund->getAmount(),
                'adjustment' => $ref,
                'at' => SentTime::utc($refund->getSettledAt() ?? $twin?->getAnsweredAt() ?? $refund->getAskedAt()),
                'forCase' => $forCase,
                'matchedBy' => $refund->getMatchedByName() ?? $twin?->getMatchedByName(),
            ];
        }

        foreach ($byRef as $adjustment) {
            $answers[] = [
                'id' => $adjustment->getId()->toRfc4122(),
                'look' => $adjustment->isRefunded() ? 'refunded' : 'declined',
                'cents' => $adjustment->getAmount(),
                'adjustment' => $adjustment->getAdjustmentRef(),
                'at' => SentTime::utc($adjustment->getAnsweredAt()),
                'forCase' => $adjustment->getCancellation()?->getId()->toRfc4122(),
                'matchedBy' => $adjustment->getMatchedByName(),
            ];
        }

        return [
            'invoiceId' => $invoice->getId()->toRfc4122(),
            'number' => $invoice->getNumber(),
            'issued' => $invoice->getIssuedAt()->format('Y-m-d'),
            'currency' => $invoice->getCurrency(),
            'taken' => $invoice->getTotal(),
            'refunded' => $invoice->getRefunded(),
            'open' => $open,
            'answers' => Vec\sort_by($answers, static fn (array $answer): string => $answer['at']),
        ];
    }

    /** @param list<Invoice> $invoices
     *  @return array<string, End> */
    private function endsOf(array $invoices): array
    {
        $refs = Vec\unique(Vec\filter_nulls(Vec\map($invoices, static fn (Invoice $invoice): ?string => $invoice->getSubscriptionRef())));
        $ends = [];

        foreach ([] === $refs ? [] : $this->subscriptionEndRepository->findBy(['subscriptionRef' => $refs]) as $end) {
            $ends[$end->getSubscriptionRef()] = ['at' => SentTime::utc($end->getEndedAt()), 'scheduled' => $end->isScheduled()];
        }

        return $ends;
    }
}
