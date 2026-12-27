<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use App\Entity\Invoice;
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
 *  @phpstan-type Window array{endsAt: DateTimeImmutable, day: string, zone: string, source: string, dated: bool} */
final readonly class CancellationRouteResolver
{
    private const array UNDATED = ['kind' => 'undated'];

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

        $qualifying = new QualifyingPayments($payments);
        $notices = new PaymentNotices($this->noticeEvidenceRepository->findStandingOn($payments));

        if ($notices->isLaterReported() || $qualifying->isLastUnsettled() || self::isUkRenewalAwaited($subscription, $payments)) {
            return self::UNDATED;
        }

        $newest = null;
        $latest = null;

        foreach ($qualifying->all() as $payment) {
            $newest = QualifyingPayments::isEea($payment) ? $this->eeaWindow($payment, $notices) : $this->windowElsewhere($payment, $notices);

            if (null === $newest) {
                return self::UNDATED;
            }

            $latest = null === $latest || $newest['endsAt'] > $latest['endsAt'] ? $newest : $latest;
        }

        if (null === $newest || null === $latest || $this->clock->now() >= $latest['endsAt']) {
            return null;
        }

        return $newest['dated'] && $newest['endsAt'] >= $latest['endsAt']
            ? ['kind' => 'dated', 'day' => $newest['day'], 'zone' => $newest['zone']]
            : self::UNDATED;
    }

    /** The subscription's year has moved on before the payment for it arrived, or without it.
     *
     *  @param list<Invoice> $payments */
    private static function isUkRenewalAwaited(Subscription $subscription, array $payments): bool
    {
        $end = $subscription->getPeriodEnd();
        $paidTo = Vec\filter_nulls(Vec\map($payments, static fn (Invoice $payment): ?DateTimeImmutable => $payment->getPeriodEndsAt()));
        $countries = [Iter\last($payments)?->getPurchaseCountry(), $subscription->getBillingAccount()->getCountryCode()];

        return BillingInterval::Year === $subscription->getBillingInterval()
            && Iter\contains($countries, QualifyingPayments::UK)
            && (null === $end || !Iter\any($paidTo, static fn (DateTimeImmutable $to): bool => $to >= $end));
    }

    /** @return ?Window null when no end can be established */
    private function eeaWindow(Invoice $purchase, PaymentNotices $notices): ?array
    {
        $transaction = $purchase->getProviderRef();
        $country = $purchase->getPurchaseCountry();

        if (null === $country || '' === $country || '' === $transaction) {
            return null;
        }

        $zones = Vec\map(DateTimeZone::listIdentifiers(DateTimeZone::PER_COUNTRY, $country), static fn (string $zone): DateTimeZone => new DateTimeZone($zone));
        $deadline = $this->coolingOffDeadline->eea(
            ['id' => $transaction, 'country' => $country, 'billedAt' => $purchase->getIssuedAt(), 'capturedAt' => $purchase->getPaidAt()],
            null,
            null,
            [] === $zones ? [] : [$country => $zones],
            [$transaction => $notices->noticeOn($purchase)],
            $this->noticeCoverage,
            [$transaction => $notices->givenOnAnyPayment()],
        );

        if (null === $deadline) {
            return null;
        }

        if ($this->clock->now() >= $deadline['deadline']['endsAt']) {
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
        }

        return [...$deadline['deadline'], 'dated' => false];
    }

    /** @return ?Window null when no last day can be established */
    private function windowElsewhere(Invoice $payment, PaymentNotices $notices): ?array
    {
        $country = $payment->getPurchaseCountry();
        $paidAt = $payment->getPaidAt();
        $zone = $payment->getPurchaseZone();
        $outcome = $notices->outcomeOn($payment);
        $kind = $outcome['kind'] ?? null;
        $onTime = Kind::OnTime === $kind;

        if (null === $country || '' === $country || null === $paidAt || (!$onTime && QualifyingPayments::UK !== $country)) {
            return null;
        }

        $given = Iter\last(Vec\sort(Vec\map($notices->givenOnAnyPayment(), static fn (array $one): string => $one['at'])));
        $boughtAt = $paidAt > $payment->getIssuedAt() ? $paidAt : $payment->getIssuedAt();
        $deadline = $onTime
            ? $this->coolingOffDeadline->baseline($country, $boughtAt, null === $zone || '' === $zone ? null : new DateTimeZone($zone), null, true, $given)
            : $this->coolingOffDeadline->ukWithoutTimelyNotice($boughtAt, Kind::Late === $kind ? $outcome['on'] ?? null : null, $given);

        return null === $deadline ? null : [...$deadline, 'dated' => $onTime];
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
