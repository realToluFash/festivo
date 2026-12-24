<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use App\Domain\Billing\Tax\CountryTable;
use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\NoticeEvidenceKind as Kind;
use App\Repository\InvoiceRepository;
use App\Repository\NoticeEvidenceRepository;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

/** @phpstan-type Route array{kind: 'dated', day: string, zone: string}|array{kind: 'undated'}
 *
 *  @phpstan-import-type Notice from CoolingOffDeadline */
final readonly class CancellationRouteResolver
{
    private const array UNDATED = ['kind' => 'undated'];

    private const string RENEWAL = 'subscription_recurring';

    private const array FIRST_PAYMENT_ORIGINS = ['api', 'web'];

    /** @param ?array{startsOn: string, source: non-empty-string, version: non-empty-string} $noticeCoverage */
    public function __construct(
        private InvoiceRepository $invoiceRepository,
        private NoticeEvidenceRepository $noticeEvidenceRepository,
        private CoolingOffDeadline $coolingOffDeadline,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        #[Autowire(param: 'app.notice_coverage')]
        private ?array $noticeCoverage,
    ) {
    }

    /** @return ?Route null once every last day that applies has passed */
    public function resolve(Subscription $subscription): ?array
    {
        $ref = $subscription->getExternalRef();
        $payments = null === $ref ? [] : $this->invoiceRepository->findPlanPaymentsOf($ref);
        $first = Iter\first($payments);

        // An earlier payment was never recorded when the oldest one held did not start the subscription.
        if (null === $first || !Iter\contains(self::FIRST_PAYMENT_ORIGINS, $first->getOrigin())
            || $subscription->getBillingInterval() !== Iter\last($payments)?->getBillingInterval()
        ) {
            return self::UNDATED;
        }

        $switch = self::yearlySwitch($payments);
        $qualifying = $switch ?? $first;
        $country = $qualifying->getPurchaseCountry();
        $evidence = $this->noticeEvidenceRepository->findStandingOn($payments);

        if (null === $country || '' === $country || Iter\any($evidence, static fn (NoticeEvidence $entry): bool => Kind::LaterReported === $entry->getKind())) {
            return self::UNDATED;
        }

        return Iter\contains(CountryTable::EEA, $country)
            ? $this->eea($qualifying, $country, $evidence)
            : $this->elsewhere($qualifying, $country, null !== $switch, $payments, $evidence);
    }

    /** @param non-empty-string $country
     * @param list<NoticeEvidence> $evidence
     *
     *  @return ?Route */
    private function eea(Invoice $purchase, string $country, array $evidence): ?array
    {
        $transaction = $purchase->getProviderRef();
        $zones = Vec\map(DateTimeZone::listIdentifiers(DateTimeZone::PER_COUNTRY, $country), static fn (string $zone): DateTimeZone => new DateTimeZone($zone));
        $deadline = '' === $transaction ? null : $this->coolingOffDeadline->eea(
            ['id' => $transaction, 'country' => $country, 'billedAt' => $purchase->getIssuedAt(), 'capturedAt' => $purchase->getPaidAt()],
            null,
            null,
            [] === $zones ? [] : [$country => $zones],
            [$transaction => self::noticeOn($purchase, $evidence)],
            $this->noticeCoverage,
            [$transaction => self::givenOnAnyPayment($evidence)],
        );

        if (null === $deadline || $this->clock->now() < $deadline['deadline']['endsAt']) {
            return self::UNDATED;
        }

        $this->keep($purchase, [
            'transaction' => $deadline['transaction'],
            'purchasedAt' => $deadline['purchasedAt']->format(\DATE_ATOM),
            'countriesChecked' => Dict\map($deadline['countriesChecked'], static fn (array $checked): array => [
                'zone' => $checked['deadline']['zone'],
                'evidenceCase' => $checked['evidenceCase'],
                'noticeSource' => $checked['noticeSource'],
                'baseDay' => $checked['baseDay'],
                'marginDays' => $checked['marginDays'],
                'day' => $checked['deadline']['day'],
            ]),
            'governedBy' => $deadline['deadline']['source'],
            'day' => $deadline['deadline']['day'],
            'endedAt' => $deadline['deadline']['endsAt']->format(\DATE_ATOM),
        ]);

        return null;
    }

    /** @param list<Invoice> $payments
     * @param list<NoticeEvidence> $evidence
     *
     *  @return ?Route */
    private function elsewhere(Invoice $qualifying, string $country, bool $switched, array $payments, array $evidence): ?array
    {
        $renewal = 'GB' === $country
            ? Iter\last(Vec\filter($payments, static fn (Invoice $payment): bool => $payment !== $qualifying
                && self::RENEWAL === $payment->getOrigin()
                && BillingInterval::Year === $payment->getBillingInterval()
                && $payment->getIssuedAt() > $qualifying->getIssuedAt()))
            : null;

        // Whether a move to yearly starts a window outside the EU and EEA is still open on sc-134204.
        if ($switched && null === $renewal) {
            return self::UNDATED;
        }

        $purchase = $renewal ?? $qualifying;
        $paidAt = $purchase->getPaidAt();
        $zone = $purchase->getPurchaseZone();

        if (null === $paidAt || $country !== $purchase->getPurchaseCountry() || !self::isOnTime($purchase, $evidence)) {
            return self::UNDATED;
        }

        $boughtAt = $paidAt > $purchase->getIssuedAt() ? $paidAt : $purchase->getIssuedAt();
        $given = Iter\last(Vec\sort(Vec\map(self::givenOnAnyPayment($evidence), static fn (array $one): string => $one['at'])));
        $deadline = $this->coolingOffDeadline->baseline(
            $country,
            $boughtAt,
            null === $zone || '' === $zone ? null : new DateTimeZone($zone),
            null === $renewal ? null : $boughtAt,
            true,
            $given,
        );

        if (null === $deadline) {
            return self::UNDATED;
        }

        return $this->clock->now() < $deadline['endsAt']
            ? ['kind' => 'dated', 'day' => $deadline['day'], 'zone' => $deadline['zone']]
            : null;
    }

    /** @param list<Invoice> $payments oldest first */
    private static function yearlySwitch(array $payments): ?Invoice
    {
        $switch = null;
        $before = null;

        foreach ($payments as $payment) {
            if (BillingInterval::Year === $payment->getBillingInterval() && null !== $before && BillingInterval::Year !== $before->getBillingInterval()) {
                $switch = $payment;
            }

            $before = $payment;
        }

        return $switch;
    }

    /** @param list<NoticeEvidence> $evidence
     *
     *  @return list<NoticeEvidence> */
    private static function on(Invoice $payment, array $evidence, Kind ...$kinds): array
    {
        return Vec\filter($evidence, static fn (NoticeEvidence $entry): bool => $entry->getInvoice() === $payment && Iter\contains($kinds, $entry->getKind()));
    }

    /** @param list<NoticeEvidence> $evidence */
    private static function isOnTime(Invoice $payment, array $evidence): bool
    {
        return [] !== self::on($payment, $evidence, Kind::OnTime)
            && [] === self::on($payment, $evidence, Kind::Late, Kind::LateUnknown, Kind::Missing, Kind::NotProven);
    }

    /** @param list<NoticeEvidence> $evidence
     *
     *  @return Notice */
    private static function noticeOn(Invoice $payment, array $evidence): array
    {
        $late = Iter\last(Vec\sort_by(self::on($payment, $evidence, Kind::Late), static fn (NoticeEvidence $entry): string => $entry->getOnDay()?->format('Y-m-d') ?? ''));

        if (null !== $late) {
            return ['late' => ['receivedOn' => $late->getOnDay()?->format('Y-m-d'), 'source' => self::source($late)]];
        }

        if ([] !== self::on($payment, $evidence, Kind::LateUnknown, Kind::Missing, Kind::NotProven)) {
            return ['failed' => true];
        }

        $onTime = Iter\first(self::on($payment, $evidence, Kind::OnTime));

        return null === $onTime ? [] : ['timely' => self::source($onTime)];
    }

    /** @param list<NoticeEvidence> $evidence
     *
     *  @return list<array{at: string, source: non-empty-string}> */
    private static function givenOnAnyPayment(array $evidence): array
    {
        $given = [];

        foreach ($evidence as $entry) {
            $day = $entry->getOnDay();

            if (Kind::LaterGiven === $entry->getKind() && null !== $day) {
                $given[] = ['at' => $day->format('Y-m-d'), 'source' => self::source($entry)];
            }
        }

        return $given;
    }

    /** @return non-empty-string */
    private static function source(NoticeEvidence $entry): string
    {
        return 'notice_evidence:' . $entry->getId()->toRfc4122();
    }

    /** @param array<string, mixed> $window */
    private function keep(Invoice $purchase, array $window): void
    {
        if ($window === $purchase->getCancellationWindow()) {
            return;
        }

        $purchase->setCancellationWindow($window);
        $this->entityManager->flush();
    }
}
