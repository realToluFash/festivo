<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Billing\EventEntitlements;
use App\Domain\Budget\BudgetRange;
use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\Model\PayerShare;
use App\Domain\Budget\Model\PaymentSums;
use App\Domain\Budget\Model\SplitPiece;
use App\Domain\Budget\PayerShares;
use App\Domain\Budget\QuantityResolver;
use App\Domain\Budget\Share\ClientPricer;
use App\Domain\Budget\StaffCosts;
use App\Domain\Event\Http\EventSerialiser;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\ScheduledPayment;
use App\Enum\PayerSplit;
use App\Enum\PlanFeature;
use App\Enum\ShareScope;
use App\Locale\Money;
use App\Repository\BudgetLineRepository;
use App\Repository\BudgetMarkupRepository;
use App\Repository\PayerPartRepository;
use App\Repository\PayerRepository;
use App\Repository\ScheduledPaymentRepository;
use BcMath\Number;
use LogicException;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Psr\Clock\ClockInterface;

final readonly class SharedBudgetSerialiser
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetMarkupRepository $budgetMarkupRepository,
        private PayerRepository $payerRepository,
        private PayerPartRepository $payerPartRepository,
        private ScheduledPaymentRepository $scheduledPaymentRepository,
        private QuantityResolver $quantityResolver,
        private StaffCosts $staffCosts,
        private EventSerialiser $eventSerialiser,
        private EventEntitlements $eventEntitlements,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<array-key, mixed> */
    public function shared(BudgetShareLink $link): array
    {
        $event = $link->getEvent();
        $currency = $event->getCurrency();
        $money = static fn (Number $minor): string => Money::written($minor, $currency);
        $pair = static fn (Number $low, Number $high): array => ['confirmed' => $money($low), 'potential' => $money($high)];
        $facts = $this->quantityResolver->factsFor($event, $this->staffCosts->of($event));
        $lines = $this->budgetLineRepository->findOnEvent($event);
        $client = ClientPricer::of(BudgetRange::of($lines, $facts), $this->budgetMarkupRepository->findOnEvent($event));
        $range = $client->range;
        $payments = $client->marked ? null : $this->scheduledPaymentRepository->findOnEvent($event);

        if (null !== $payments && !$this->paymentsShown($event, $payments)) {
            $payments = null;
        }

        $read = [
            'scope' => $link->getScope()->value,
            'event' => [
                'id' => $event->getId()->toRfc4122(),
                'name' => $event->getName(),
                'timeZone' => $event->getTimeZone(),
                'currency' => $currency,
                'cover' => $this->eventSerialiser->coverOf($event),
            ],
            'sharedBy' => $event->getOrganisation()->getName(),
            'updatedAt' => $this->clock->now()->format(\DATE_ATOM),
            'heads' => [
                'coming' => $facts->accepted,
                'ifAllCome' => $facts->ifAllCome,
                'stillToAnswer' => Math\maxva(0, $facts->ifAllCome - $facts->accepted),
            ],
            'days' => $facts->eventDays,
            'perHead' => null,
            'category' => null,
            'payer' => null,
            'lines' => [],
            'covers' => [],
        ];

        $ordered = Vec\sort($range->lines, static fn (LineCost $a, LineCost $b): int => PayerShares::categoryOrder($a->line) <=> PayerShares::categoryOrder($b->line));

        return match ($link->getScope()) {
            ShareScope::Whole => [
                ...$read,
                'total' => $range->counts() ? $pair($range->confirmedMinor, $range->potentialMinor) : null,
                'staffPayExcluded' => $range->excludesStaffPay(),
                'notPriced' => $range->notPriced,
                'perHead' => [
                    'confirmed' => self::maybe($range->confirmedPerHead(), $money),
                    'potential' => self::maybe($range->potentialPerHead(), $money),
                ],
                'lines' => Vec\map($ordered, static fn (LineCost $cost): array => self::line($cost, $pair)),
                'payments' => null === $payments ? null : self::payments($payments, $money),
            ],
            ShareScope::Category => $this->category($link, $read, $ordered, $payments, $pair, $money),
            ShareScope::Payer => $this->payer($link, $read, $range, $payments, $pair, $money),
        };
    }

    /**
     * @param array<string, mixed>                                                  $read
     * @param list<LineCost>                                                        $ordered
     * @param ?list<ScheduledPayment>                                               $payments
     * @param callable(Number, Number): array{confirmed: string, potential: string} $pair
     * @param callable(Number): string                                              $money
     */
    private function category(BudgetShareLink $link, array $read, array $ordered, ?array $payments, callable $pair, callable $money): array
    {
        $category = $link->getCategory() ?? throw new LogicException('A category\'s link names its category.');
        $in = Vec\filter($ordered, static fn (LineCost $cost): bool => $cost->line->getCategory() === $category);
        $engagements = Vec\filter_nulls(Vec\map($in, static fn (LineCost $cost) => $cost->line->getAgreedIn()));

        return [
            ...$read,
            'category' => $category->value,
            'total' => LineCost::counts($in) ? $pair(
                PayerShares::sum(Vec\map($in, static fn (LineCost $cost): Number => $cost->confirmedMinor)),
                PayerShares::sum(Vec\map($in, static fn (LineCost $cost): Number => $cost->potentialMinor)),
            ) : null,
            'staffPayExcluded' => LineCost::excludesStaffPay($in),
            'notPriced' => Iter\count(Vec\filter($in, static fn (LineCost $cost): bool => $cost->line->isNotPriced())),
            'lines' => Vec\map($in, static fn (LineCost $cost): array => self::line($cost, $pair)),
            'payments' => null === $payments ? null : self::payments(
                Vec\filter($payments, static fn (ScheduledPayment $payment): bool => Iter\contains($engagements, $payment->getEngagement())),
                $money,
            ),
        ];
    }

    /**
     * @param array<string, mixed>                                                  $read
     * @param ?list<ScheduledPayment>                                               $payments
     * @param callable(Number, Number): array{confirmed: string, potential: string} $pair
     * @param callable(Number): string                                              $money
     */
    private function payer(BudgetShareLink $link, array $read, BudgetRange $range, ?array $payments, callable $pair, callable $money): array
    {
        $event = $link->getEvent();
        $payer = $link->getPayer() ?? throw new LogicException('A payer\'s link that opens names its payer.');
        $shares = PayerShares::of($range, $this->payerRepository->findOnEvent($event), $this->payerPartRepository->findOnEvent($event), $payments ?? []);
        $share = Iter\search($shares->payers, static fn (PayerShare $one): bool => $one->payer === $payer) ?? new PayerShare($payer);
        $still = static fn (Number $end): Number => $end->compare($share->paidMinor) > 0 ? $end->sub($share->paidMinor) : new Number(0);
        $covers = $share->covers;
        $engagements = Vec\filter_nulls(Vec\map($covers, static fn (SplitPiece $piece) => $piece->line->cost->line->getAgreedIn()));

        return [
            ...$read,
            'payer' => $payer->getName(),
            'total' => $share->counts() ? $pair($share->confirmedMinor, $share->potentialMinor) : null,
            'staffPayExcluded' => $share->excludesStaffPay(),
            'notPriced' => Iter\count(Vec\filter($covers, static fn (SplitPiece $piece): bool => $piece->line->isNotPriced())),
            'covers' => Vec\map($covers, static fn (SplitPiece $piece): array => [
                'label' => $piece->line->cost->line->getLabel(),
                'notPriced' => $piece->line->isNotPriced(),
                'erased' => $piece->line->cost->erased,
                'part' => $piece->line->cost->erased ? null : $pair($piece->confirmedMinor, $piece->potentialMinor),
                'how' => $piece->line->cost->erased ? null : self::how($piece),
                'percent' => !$piece->line->cost->erased && !$piece->rest && PayerSplit::Percent === $piece->line->split ? PayersSerialiser::percent((int) $piece->value) : null,
            ]),
            'payments' => null === $payments ? null : [
                'recorded' => $share->paidMinor->compare(0) > 0 || Iter\any($payments, static fn (ScheduledPayment $payment): bool => !$payment->isCancelled() && Iter\contains($engagements, $payment->getEngagement())),
                'paid' => $money($share->paidMinor),
                'still' => $share->counts() ? $pair($still($share->confirmedMinor), $still($share->potentialMinor)) : null,
                'next' => null,
            ],
        ];
    }

    /**
     * @param list<ScheduledPayment>   $payments
     * @param callable(Number): string $money
     */
    private static function payments(array $payments, callable $money): array
    {
        $sums = PaymentSums::of($payments);
        $owed = Vec\sort(
            Vec\filter($payments, static fn (ScheduledPayment $payment): bool => !$payment->isPaid() && !$payment->isCancelled()),
            static fn (ScheduledPayment $a, ScheduledPayment $b): int => [$a->getDueOn(), $a->getId()->toRfc4122()] <=> [$b->getDueOn(), $b->getId()->toRfc4122()],
        );
        $next = Iter\first($owed);
        $still = $money(new Number($sums->outstandingMinor));

        return [
            'recorded' => $sums->paidCount + $sums->outstandingCount > 0,
            'paid' => $money(new Number($sums->paidMinor)),
            'still' => ['confirmed' => $still, 'potential' => $still],
            'next' => null === $next ? null : [
                'amount' => $money(new Number($next->getAmountMinor())),
                'vendor' => $next->getEngagement()->getVendor()->getName(),
                'dueOn' => $next->getDueOn()->format('Y-m-d'),
            ],
        ];
    }

    /** @param list<ScheduledPayment> $payments */
    private function paymentsShown(Event $event, array $payments): bool
    {
        return $this->eventEntitlements->unlocks($event, PlanFeature::Vendors)
            || Iter\any($payments, static fn (ScheduledPayment $payment): bool => null !== $payment->getPaidAmountMinor() && !$payment->isCancelled());
    }

    /**
     * @param callable(Number, Number): array{confirmed: string, potential: string} $pair
     */
    private static function line(LineCost $cost, callable $pair): array
    {
        $line = $cost->line;

        return [
            'label' => $line->getLabel(),
            'category' => $line->getCategory()->value,
            'basis' => $line->getBasis()->value,
            'notPriced' => $line->isNotPriced(),
            'erased' => $cost->erased,
            'cost' => $cost->erased ? null : $pair($cost->confirmedMinor, $cost->potentialMinor),
        ];
    }

    private static function how(SplitPiece $piece): string
    {
        if ($piece->rest) {
            return 'rest';
        }

        return match ($piece->line->split) {
            PayerSplit::Percent => 'percent',
            PayerSplit::Fixed => 'fixed',
            default => 'one',
        };
    }

    /** @param callable(Number): string $money */
    private static function maybe(?Number $minor, callable $money): ?string
    {
        return null === $minor ? null : $money($minor);
    }
}
