<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Budget\AgainstPlan;
use App\Domain\Budget\BudgetRange;
use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\Model\PlanCategory;
use App\Domain\Budget\Model\PlanFigures;
use App\Domain\Budget\Model\PlanQuote;
use App\Domain\Budget\Model\QuantityFacts;
use App\Domain\Budget\QuantityResolver;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Entity\Event;
use App\Enum\CostCategory;
use App\Enum\EventPhase;
use App\Enum\PlanFeature;
use App\Http\Access\Interfaces\PlanFeaturesInterface;
use App\Locale\Money;
use App\Repository\BudgetLineRepository;
use App\Repository\QuoteRepository;
use App\Repository\ScheduledPaymentRepository;
use App\Repository\VendorEngagementRepository;
use BcMath\Number;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * Against plan (sc-89): recomputed on every read, a view and never a record. Without `vendors` the read is sc-84's range, cost per head and lines, and every comparison figure is absent rather than zeroed, so no client can draw a false zero; `planned` is null when all of it was staff pay since erased (sc-206777).
 *
 * @phpstan-type PlannedLine array{id: string, label: string, category: string, basis: string, rate: ?string, amount: ?string, currency: string, note: ?string, notPriced: bool, quantity: array{count: int, source: string, reason: ?string}, createdAt: string, updatedAt: string, erased: bool, planned: ?string}
 * @phpstan-type Figures array{planned: ?string, staffPayExcluded: bool, committed: string, paid: string, outstanding: string, notPriced: int, payments: array{paid: int, outstanding: int}}
 * @phpstan-type Variance array{amount: string, percent: ?string}
 * @phpstan-type QuoteRow array{id: string, vendor: array{id: string, name: string}, categories: list<string>, planned: ?string, committed: string, paid: string, outstanding: string, notPriced: int, payments: array{paid: int, outstanding: int}, staffPayExcluded: bool, variance: ?Variance, lines: list<PlannedLine>}
 * @phpstan-type CategoryRow array{category: string, planned: ?string, committed: string, paid: string, outstanding: string, notPriced: int, payments: array{paid: int, outstanding: int}, staffPayExcluded: bool, quotes: list<QuoteRow>, lines: list<PlannedLine>}
 * @phpstan-type After array{paid: string, attended: int, accepted: int, perHead: array{attended: ?string, accepted: ?string, planned: ?string}}
 * @phpstan-type Comparison array{currency: string, entitled: true, notPriced: int, staffPayExcluded: bool, planned: ?string, committed: string, paid: string, outstanding: string, payments: array{paid: int, outstanding: int}, categories: list<CategoryRow>, across: list<QuoteRow>, after: ?After}
 * @phpstan-type Planning array{currency: string, entitled: false, staffPayExcluded: bool, confirmed: ?string, potential: ?string, perHead: array{confirmed: array{amount: ?string, heads: int}, potential: array{amount: ?string, heads: int}}, notPriced: int, lines: list<array{id: string, label: string, category: string, basis: string, rate: ?string, amount: ?string, currency: string, note: ?string, notPriced: bool, quantity: array{count: int, source: string, reason: ?string}, createdAt: string, updatedAt: string, erased: bool, cost: array{confirmed: string, potential: string}|null}>}
 */
final readonly class AgainstPlanSerialiser
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetSerialiser $budgetSerialiser,
        private QuantityResolver $quantityResolver,
        private VendorEngagementRepository $engagementRepository,
        private QuoteRepository $quoteRepository,
        private ScheduledPaymentRepository $paymentRepository,
        private HeadcountCalculator $headcountCalculator,
        private PlanFeaturesInterface $planFeatures,
        private ClockInterface $clock,
    ) {
    }

    /** @return Comparison|Planning */
    public function read(Event $event): array
    {
        if (!$this->planFeatures->unlocksOn($event, PlanFeature::Vendors)) {
            $planning = $this->budgetSerialiser->range($event);

            return [
                'currency' => $planning['currency'],
                'entitled' => false,
                'confirmed' => $planning['confirmed'],
                'potential' => $planning['potential'],
                'perHead' => $planning['perHead'],
                'notPriced' => $planning['notPriced'],
                'staffPayExcluded' => $planning['staffPayExcluded'],
                'lines' => $planning['lines'],
            ];
        }

        $currency = $event->getCurrency();
        $facts = $this->quantityResolver->factsFor($event);
        $range = BudgetRange::of($this->budgetLineRepository->findOnEvent($event), $facts);

        $plan = AgainstPlan::of($range, $this->engagementRepository->findOnEvent($event), $this->quoteRepository->findOnEvent($event), $this->paymentRepository->findOnEvent($event));
        $money = static fn (Number $minor): string => Money::written($minor, $currency);
        $written = static fn (?Number $minor): ?string => null === $minor ? null : $money($minor);
        $line = static fn (LineCost $cost): array => [...BudgetSerialiser::line($cost->line, $facts), 'planned' => $cost->erased ? null : $money($cost->confirmedMinor)];
        $figures = static fn (PlanFigures $figures): array => [
            'planned' => $written($figures->planned()),
            'staffPayExcluded' => 0 < $figures->erased,
            'committed' => $money($figures->committedMinor),
            'paid' => $money($figures->paidMinor),
            'outstanding' => $money($figures->outstandingMinor),
            'notPriced' => $figures->notPriced,
            'payments' => ['paid' => $figures->paidPayments, 'outstanding' => $figures->outstandingPayments],
        ];
        $quote = static function (PlanQuote $quote) use ($figures, $line, $money, $written): array {
            $variance = $quote->variance();

            return [
                'id' => $quote->engagement->getId()->toRfc4122(),
                'vendor' => ['id' => $quote->engagement->getVendor()->getId()->toRfc4122(), 'name' => $quote->engagement->getVendor()->getName()],
                'categories' => Vec\map($quote->categories, static fn (CostCategory $category): string => $category->value),
                ...$figures($quote->figures),
                'planned' => $quote->coversNoLine() ? null : $written($quote->figures->planned()),
                'variance' => null === $variance ? null : ['amount' => $money($variance->amountMinor), 'percent' => null === $variance->percent ? null : (string) $variance->percent],
                'lines' => Vec\map($quote->lines, $line),
            ];
        };

        return [
            'currency' => $currency,
            'entitled' => true,
            ...$figures($plan->event),
            'categories' => Vec\map($plan->categories, static fn (PlanCategory $category): array => [
                'category' => $category->category->value,
                ...$figures($category->figures()),
                'quotes' => Vec\map($category->quotes, $quote),
                'lines' => Vec\map($category->lines, $line),
            ]),
            'across' => Vec\map($plan->across, $quote),
            'after' => $this->after($event, $range, $facts, $plan->event->paidMinor, $money),
        ];
    }

    /**
     * @param callable(Number): string $money
     *
     * @return ?After
     */
    private function after(Event $event, BudgetRange $range, QuantityFacts $facts, Number $paid, callable $money): ?array
    {
        if (EventPhase::Finished !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now())) {
            return null;
        }

        $attended = $this->headcountCalculator->forEvents([$event])[$event->getId()->toRfc4122()]['attended'];
        $written = static fn (?Number $minor): ?string => null === $minor ? null : $money($minor);

        return [
            'paid' => $money($paid),
            'attended' => $attended,
            'accepted' => $facts->accepted,
            'perHead' => [
                'attended' => $written(BudgetRange::perHead($paid, $attended)),
                'accepted' => $written(BudgetRange::perHead($paid, $facts->accepted)),
                'planned' => $written($range->confirmedPerHead()),
            ],
        ];
    }
}
