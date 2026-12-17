<?php

declare(strict_types=1);

namespace App\Domain\Budget\Template;

use App\Domain\Budget\Model\LineActual;
use App\Domain\Budget\Model\PaymentSums;
use App\Domain\Budget\QuantityResolver;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Entity\Quote;
use App\Entity\ScheduledPayment;
use App\Enum\CostBasis;
use App\Enum\EventPhase;
use App\Repository\BudgetLineRepository;
use App\Repository\QuoteRepository;
use App\Repository\ScheduledPaymentRepository;
use Psl\Dict;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** The rate that actually applied (sc-96, Decided 18 Oct), never splitting a quote's payments across its lines. What was paid is divided by the quantity sc-83's resolver gives now (Decided 7 Dec), so a change to a concluded event's guests or seating moves its actual rates. */
final readonly class ActualRates
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private QuoteRepository $quoteRepository,
        private ScheduledPaymentRepository $paymentRepository,
        private QuantityResolver $quantityResolver,
        private ClockInterface $clock,
    ) {
    }

    public function concluded(Event $event): bool
    {
        return EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now())
            && !EventPhase::calledOff($event->getEndedAt(), $event->getStartsAt());
    }

    /** @return list<LineActual> in the order the lines were added */
    public function of(Event $event): array
    {
        $lines = $this->budgetLineRepository->findOnEvent($event);

        if (!$this->concluded($event)) {
            return Vec\map($lines, static fn (BudgetLine $line): LineActual => new LineActual($line, 0, null, LineActual::NOT_OVER));
        }

        $facts = $this->quantityResolver->factsFor($event);
        $quoted = Dict\from_keys(
            Vec\map(
                Vec\filter($this->quoteRepository->findOnEvent($event), static fn (Quote $quote): bool => null === $quote->getSupersededAt()),
                static fn (Quote $quote): string => $quote->getEngagement()->getId()->toRfc4122(),
            ),
            static fn (): bool => true,
        );
        $paid = Dict\map(
            Dict\group_by($this->paymentRepository->findOnEvent($event), static fn (ScheduledPayment $payment): string => $payment->getEngagement()->getId()->toRfc4122()),
            static fn (array $payments): int => PaymentSums::of($payments)->paidMinor,
        );
        $under = Dict\count_values(Vec\filter_nulls(Vec\map($lines, static fn (BudgetLine $line): ?string => $line->getAgreedIn()?->getId()->toRfc4122())));

        return Vec\map($lines, static function (BudgetLine $line) use ($facts, $quoted, $paid, $under): LineActual {
            $quantity = QuantityResolver::resolve($line->getBasis(), $facts)->count;
            $engagement = $line->getAgreedIn()?->getId()->toRfc4122();
            $paidMinor = null === $engagement ? null : $paid[$engagement] ?? 0;
            $fallback = match (true) {
                CostBasis::PerStaffHour === $line->getBasis() => LineActual::STAFF_TIME,
                CostBasis::FromMenu === $line->getBasis() => LineActual::FROM_MENU,
                null === $engagement || !isset($quoted[$engagement]) => LineActual::NO_QUOTE,
                ($under[$engagement] ?? 0) > 1 => LineActual::SHARED_QUOTE,
                0 === ($line->getPriceMinor() ?? 0) => LineActual::NEVER_PRICED,
                0 === $paidMinor => LineActual::NOTHING_PAID,
                0 === $quantity => LineActual::NO_QUANTITY,
                default => null,
            };

            return new LineActual($line, $quantity, $paidMinor, $fallback);
        });
    }
}
