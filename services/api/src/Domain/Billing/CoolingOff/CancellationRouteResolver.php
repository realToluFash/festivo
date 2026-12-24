<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use App\Domain\Billing\Cancellation\NoticeOutcome;
use App\Domain\Billing\Tax\CountryTable;
use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\NoticeEvidenceKind as Kind;
use App\Repository\InvoiceRepository;
use App\Repository\NoticeEvidenceRepository;
use DateTimeImmutable;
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

    private const string UK = 'GB';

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

        $switches = self::yearlySwitches($payments);
        $qualifying = Iter\last($switches) ?? $first;
        $country = $qualifying->getPurchaseCountry();
        $evidence = $this->noticeEvidenceRepository->findStandingOn($payments);

        if (null === $country || '' === $country || Iter\any($evidence, static fn (NoticeEvidence $entry): bool => Kind::LaterReported === $entry->getKind())) {
            return self::UNDATED;
        }

        return Iter\contains(CountryTable::EEA, $country)
            ? $this->eea($qualifying, $country, $evidence)
            : $this->elsewhere($country, $first, $payments, $switches, $evidence);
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
     * @param list<Invoice>        $switches
     * @param list<NoticeEvidence> $evidence
     *
     *  @return ?Route */
    private function elsewhere(string $country, Invoice $first, array $payments, array $switches, array $evidence): ?array
    {
        $events = Vec\filter($payments, static fn (Invoice $payment): bool => $payment === $first
            || Iter\contains($switches, $payment)
            || self::isUkYearlyRenewal($payment, $country));

        // Whether a move to yearly starts a window outside the EU and EEA is still open on sc-134204. A later UK yearly renewal has its own.
        if ([] !== $switches && Iter\last($events) === Iter\last($switches)) {
            return self::UNDATED;
        }

        $given = Iter\last(Vec\sort(Vec\map(self::givenOnAnyPayment($evidence), static fn (array $one): string => $one['at'])));
        $newest = null;
        $latest = null;

        foreach ($events as $event) {
            $newest = $this->windowOf($event, $country, self::outcomeOn($event, $evidence), $given);

            if (null === $newest) {
                return self::UNDATED;
            }

            $latest = null === $latest || $newest['endsAt'] > $latest['endsAt'] ? $newest : $latest;
        }

        if (null === $newest || null === $latest || $this->clock->now() >= $latest['endsAt']) {
            return null;
        }

        return $newest['onTime'] && $newest['endsAt'] >= $latest['endsAt']
            ? ['kind' => 'dated', 'day' => $newest['day'], 'zone' => $newest['zone']]
            : self::UNDATED;
    }

    /** @param ?array{kind: Kind, on: ?string, ...} $outcome
     *
     *  @return ?array{endsAt: DateTimeImmutable, day: string, zone: string, onTime: bool, ...} null when no last day can be established */
    private function windowOf(Invoice $event, string $country, ?array $outcome, ?string $given): ?array
    {
        $paidAt = $event->getPaidAt();
        $zone = $event->getPurchaseZone();
        $kind = $outcome['kind'] ?? null;
        $onTime = Kind::OnTime === $kind;

        if (null === $paidAt || $country !== $event->getPurchaseCountry() || (!$onTime && self::UK !== $country)) {
            return null;
        }

        $boughtAt = $paidAt > $event->getIssuedAt() ? $paidAt : $event->getIssuedAt();
        $deadline = $onTime
            ? $this->coolingOffDeadline->baseline($country, $boughtAt, null === $zone || '' === $zone ? null : new DateTimeZone($zone), null, true, $given)
            : $this->coolingOffDeadline->ukWithoutTimelyNotice($boughtAt, Kind::Late === $kind ? $outcome['on'] ?? null : null, $given);

        return null === $deadline ? null : [...$deadline, 'onTime' => $onTime];
    }

    private static function isUkYearlyRenewal(Invoice $payment, string $country): bool
    {
        return self::RENEWAL === $payment->getOrigin()
            && BillingInterval::Year === $payment->getBillingInterval()
            && Iter\contains([$country, $payment->getPurchaseCountry()], self::UK);
    }

    /** @param list<Invoice> $payments oldest first
     *
     *  @return list<Invoice> */
    private static function yearlySwitches(array $payments): array
    {
        $switches = [];
        $before = null;

        foreach ($payments as $payment) {
            if (BillingInterval::Year === $payment->getBillingInterval() && null !== $before && BillingInterval::Year !== $before->getBillingInterval()) {
                $switches[] = $payment;
            }

            $before = $payment;
        }

        return $switches;
    }

    /** @param list<NoticeEvidence> $evidence
     *
     *  @return ?array{kind: Kind, on: ?string, source: non-empty-string} */
    private static function outcomeOn(Invoice $payment, array $evidence): ?array
    {
        return NoticeOutcome::of(Vec\map(
            Vec\filter($evidence, static fn (NoticeEvidence $entry): bool => $entry->getInvoice() === $payment),
            static fn (NoticeEvidence $entry): array => ['kind' => $entry->getKind(), 'on' => $entry->getOnDay()?->format('Y-m-d'), 'source' => self::source($entry)],
        ));
    }

    /** @param list<NoticeEvidence> $evidence
     *
     *  @return Notice */
    private static function noticeOn(Invoice $payment, array $evidence): array
    {
        $outcome = self::outcomeOn($payment, $evidence);

        if (null === $outcome) {
            return [];
        }

        return match ($outcome['kind']) {
            Kind::Late => ['late' => ['receivedOn' => $outcome['on'], 'source' => $outcome['source']]],
            Kind::OnTime => ['timely' => $outcome['source']],
            default => ['failed' => true],
        };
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
