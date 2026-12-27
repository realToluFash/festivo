<?php

declare(strict_types=1);

namespace App\Domain\Budget\Http;

use App\Domain\Budget\BudgetRange;
use App\Domain\Budget\BudgetWhatIf;
use App\Domain\Budget\CeilingTotals;
use App\Domain\Budget\Model\CeilingCrossing;
use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\Model\LineMove;
use App\Domain\Budget\Model\MenuCost;
use App\Domain\Budget\Model\MenuCostRow;
use App\Domain\Budget\Model\MenuCourseCost;
use App\Domain\Budget\Model\Quantity;
use App\Domain\Budget\Model\QuantityFacts;
use App\Domain\Budget\Model\WhatIfChanges;
use App\Domain\Budget\QuantityResolver;
use App\Domain\Budget\StaffCosts;
use App\Entity\BudgetCeiling;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Enum\CeilingState;
use App\Enum\CostBasis;
use App\Enum\CostCategory;
use App\Locale\Money;
use App\Repository\BudgetCeilingRepository;
use App\Repository\BudgetLineRepository;
use BcMath\Number;
use Psl\Dict;
use Psl\Vec;

/**
 * @phpstan-type Line array{id: string, label: string, category: string, basis: string, rate: ?string, amount: ?string, currency: string, note: ?string, notPriced: bool, quantity: array{count: int, source: string, reason: ?string}, createdAt: string, updatedAt: string, erased: bool}
 * @phpstan-type CostedLine array{id: string, label: string, category: string, basis: string, rate: ?string, amount: ?string, currency: string, note: ?string, notPriced: bool, quantity: array{count: int, source: string, reason: ?string}, createdAt: string, updatedAt: string, erased: bool, cost: array{confirmed: string, potential: string}|null}
 * @phpstan-type PerHead array{amount: ?string, heads: int}
 * @phpstan-type Counted array{count: int, source: string, reason: ?string}
 * @phpstan-type Held array{amount: string, state: string, confirmed: ?string, potential: ?string}
 * @phpstan-type CategoryHeld array{category: string, amount: string, state: string, confirmed: ?string, potential: ?string}
 * @phpstan-type Ceiling array{whole: ?Held, categories: list<CategoryHeld>}
 * @phpstan-type MenuRow array{id: string, kind: string, name: string, dish: ?string, dishId: string, guests: ?int, cost: ?string, subtotal: ?string}
 * @phpstan-type AtAverageRow array{guests: int, subtotal: ?string}
 * @phpstan-type MenuCourse array{id: string, name: string, average: ?string, missing: list<string>, noneForEveryone: bool, rows: list<MenuRow>, kitchen: AtAverageRow, skipped: int, notChosen: AtAverageRow, needsHost: AtAverageRow, menuChanged: AtAverageRow, notNamed: AtAverageRow, subtotal: string}
 * @phpstan-type Menu array{hasMenu: bool, confirmed: string, potential: string, answered: int, room: int, courses: list<MenuCourse>, atAverage: array{notChosen: int, needsHost: int, menuChanged: int, notNamed: int}, notCounted: array{dishes: list<array{id: string, name: string, dishId: string, guests: int}>, courses: list<array{id: string, name: string, guests: int, noneForEveryone: bool}>, waiting: int}}
 * @phpstan-type Range array{currency: string, staffingErased: bool, staffPayExcluded: bool, confirmed: ?string, potential: ?string, perHead: array{confirmed: PerHead, potential: PerHead}, notPriced: int, staff: ?StaffHeadline, quantities: array<string, Counted>, lines: list<CostedLine>, ceiling: Ceiling, menu: Menu}
 *
 * @phpstan-import-type Headline from StaffRatesSerialiser as StaffHeadline
 *
 * @phpstan-type Moved array{from: string, to: string, delta: string}
 * @phpstan-type MovedLine array{id: string, label: string, category: string, basis: string, quantity: array{confirmed: array{from: int, to: int}, potential: array{from: int, to: int}, reason: ?string}, known: bool, cost: array{confirmed: Moved, potential: Moved}|null}
 * @phpstan-type Crossing array{category: ?string, figure: string, total: string, ceiling: string}
 * @phpstan-type WhatIf array{currency: string, staffPayExcluded: bool, confirmed: Moved, potential: Moved, fullCostKnown: bool, lines: list<MovedLine>, ceiling: ?Crossing}
 */
final readonly class BudgetSerialiser
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetCeilingRepository $budgetCeilingRepository,
        private QuantityResolver $quantityResolver,
        private StaffCosts $staffCosts,
        private StaffRatesSerialiser $staffRatesSerialiser,
    ) {
    }

    /** @return array{currency: string, lines: list<Line>} */
    public function list(Event $event): array
    {
        $facts = $this->quantityResolver->factsFor($event);

        return [
            'currency' => $event->getCurrency(),
            'lines' => Vec\map($this->budgetLineRepository->findOnEvent($event), static fn (BudgetLine $line): array => self::line($line, $facts)),
        ];
    }

    /**
     * The range and cost per head (sc-84), worked out on every read because an RSVP moves them, with what each basis counts today so Add a cost asks for no number (sc-85), and Staff rates' headline, which the staff-time line costs (sc-101). Once staff pay was erased (sc-206777) its line has no cost, and every figure over it leaves it out, or is null when nothing else is in it.
     *
     * @return Range
     */
    public function range(Event $event): array
    {
        $currency = $event->getCurrency();
        $staff = $this->staffCosts->of($event);
        $facts = $this->quantityResolver->factsFor($event, $staff);
        $range = BudgetRange::of($this->budgetLineRepository->findOnEvent($event), $facts);
        $money = static fn (?Number $minor): ?string => null === $minor ? null : Money::written($minor, $currency);

        return [
            'currency' => $currency,
            'staffingErased' => $event->isStaffingErased(),
            'staffPayExcluded' => $range->excludesStaffPay(),
            'confirmed' => $range->counts() ? Money::written($range->confirmedMinor, $currency) : null,
            'potential' => $range->counts() ? Money::written($range->potentialMinor, $currency) : null,
            'perHead' => [
                'confirmed' => ['amount' => $money($range->confirmedPerHead()), 'heads' => $range->confirmedHeads],
                'potential' => ['amount' => $money($range->potentialPerHead()), 'heads' => $range->potentialHeads],
            ],
            'notPriced' => $range->notPriced,
            'staff' => $event->isStaffingErased() ? null : $this->staffRatesSerialiser->headline($event, $staff),
            'quantities' => Dict\from_entries(Vec\map(CostBasis::cases(), static fn (CostBasis $basis): array => [$basis->value, self::counted(QuantityResolver::resolve($basis, $facts))])),
            'lines' => Vec\map($range->lines, static fn (LineCost $cost): array => [
                ...self::line($cost->line, $facts),
                'cost' => $cost->erased ? null : ['confirmed' => Money::written($cost->confirmedMinor, $currency), 'potential' => Money::written($cost->potentialMinor, $currency)],
            ]),
            'ceiling' => $this->ceiling($range, $this->budgetCeilingRepository->findOnEvent($event), $currency),
            'menu' => self::menu($facts->menu ?? MenuCost::none(), $facts->ifAllCome - $facts->accepted, $currency),
        ];
    }

    /**
     * What a From the menu line costs and would cost (sc-163895), whether or not the budget has one, so Add a cost can show its figure: counts only, never a guest's name, for budget.read.
     *
     * @return Menu
     */
    private static function menu(MenuCost $menu, int $extraHeads, string $currency): array
    {
        $money = static fn (?int $minor): ?string => null === $minor ? null : Money::written($minor, $currency);
        $atAverage = static fn (MenuCourseCost $course, int $guests): array => ['guests' => $guests, 'subtotal' => $money($course->atAverage($guests))];

        return [
            'hasMenu' => $menu->hasMenu(),
            'confirmed' => Money::written($menu->confirmedMinor(), $currency),
            'potential' => Money::written($menu->potentialMinor($extraHeads), $currency),
            'answered' => $menu->answered,
            'room' => $menu->room,
            'courses' => Vec\map($menu->courses, static fn (MenuCourseCost $course): array => [
                'id' => $course->id,
                'name' => $course->name,
                'average' => $money($course->averageMinor()),
                'missing' => $course->missing,
                'noneForEveryone' => $course->noneForEveryone,
                'rows' => Vec\map($course->rows, static fn (MenuCostRow $row): array => [
                    'id' => $row->id,
                    'kind' => $row->kind,
                    'name' => $row->name,
                    'dish' => $row->dishName,
                    'dishId' => $row->dishId,
                    'guests' => $row->guests,
                    'cost' => $money($row->costMinor),
                    'subtotal' => $money($row->subtotalMinor()),
                ]),
                'kitchen' => $atAverage($course, $course->kitchen),
                'skipped' => $course->skipped,
                'notChosen' => $atAverage($course, $course->notChosen),
                'needsHost' => $atAverage($course, $course->needsHost),
                'menuChanged' => $atAverage($course, $course->menuChanged),
                'notNamed' => $atAverage($course, $course->notNamed),
                'subtotal' => Money::written($course->subtotalMinor(), $currency),
            ]),
            'atAverage' => $menu->atAverage,
            'notCounted' => [
                'dishes' => Vec\flat_map($menu->courses, static fn (MenuCourseCost $course): array => Vec\map($course->unpricedRows(), static fn (MenuCostRow $row): array => [
                    'id' => $row->id,
                    'name' => null === $row->dishName ? $row->name : $row->dishName . ' · ' . $row->name,
                    'dishId' => $row->dishId,
                    'guests' => $row->guests ?? 0,
                ])),
                'courses' => Vec\map($menu->coursesLeftOut(), static fn (MenuCourseCost $course): array => [
                    'id' => $course->id,
                    'name' => $course->name,
                    'guests' => $course->atAverageGuests(),
                    'noneForEveryone' => $course->noneForEveryone,
                ]),
                'waiting' => $menu->waiting,
            ],
        ];
    }

    /**
     * Each ceiling with its state and the totals it is held against (sc-90): worked out here once, so the web, the apps and the what-if answer cannot disagree.
     *
     * @param list<BudgetCeiling> $ceilings
     *
     * @return Ceiling
     */
    private function ceiling(BudgetRange $range, array $ceilings, string $currency): array
    {
        $held = static function (BudgetCeiling $ceiling) use ($range, $currency): array {
            if (!CeilingTotals::comparable($range, $ceiling->getCategory())) {
                return ['amount' => Money::written($ceiling->getAmountMinor(), $currency), 'state' => CeilingState::NotCompared->value, 'confirmed' => null, 'potential' => null];
            }

            [$confirmed, $potential] = CeilingTotals::of($range, $ceiling->getCategory());

            return [
                'amount' => Money::written($ceiling->getAmountMinor(), $currency),
                'state' => CeilingState::of($confirmed, $potential, $ceiling->getAmountMinor())->value,
                'confirmed' => Money::written($confirmed, $currency),
                'potential' => Money::written($potential, $currency),
            ];
        };
        $whole = Vec\filter($ceilings, static fn (BudgetCeiling $ceiling): bool => null === $ceiling->getCategory());
        $byCategory = Dict\reindex(Vec\filter($ceilings, static fn (BudgetCeiling $ceiling): bool => null !== $ceiling->getCategory()), static fn (BudgetCeiling $ceiling): string => $ceiling->getCategory()?->value ?? '');

        return [
            'whole' => [] === $whole ? null : $held($whole[0]),
            'categories' => Vec\filter_nulls(Vec\map(CostCategory::cases(), static function (CostCategory $category) use ($byCategory, $held): ?array {
                $ceiling = $byCategory[$category->value] ?? null;

                return null === $ceiling ? null : ['category' => $category->value, ...$held($ceiling)];
            })),
        ];
    }

    /** @return WhatIf */
    public function whatIf(Event $event, QuantityFacts $facts, WhatIfChanges $changes): array
    {
        $currency = $event->getCurrency();
        $answer = BudgetWhatIf::of($this->budgetLineRepository->findOnEvent($event), $facts, $changes);
        $crossing = CeilingTotals::crossed($answer->now, $answer->then, $this->budgetCeilingRepository->findOnEvent($event));
        $moved = static fn (Number $from, Number $to): array => [
            'from' => Money::written($from, $currency),
            'to' => Money::written($to, $currency),
            'delta' => Money::written($to->sub($from), $currency),
        ];

        return [
            'currency' => $currency,
            'staffPayExcluded' => $answer->now->excludesStaffPay(),
            'confirmed' => $moved($answer->now->confirmedMinor, $answer->then->confirmedMinor),
            'potential' => $moved($answer->now->potentialMinor, $answer->then->potentialMinor),
            'fullCostKnown' => $answer->fullyKnown(),
            'lines' => Vec\map($answer->moves, static fn (LineMove $move): array => [
                'id' => $move->now->line->getId()->toRfc4122(),
                'label' => $move->now->line->getLabel(),
                'category' => $move->now->line->getCategory()->value,
                'basis' => $move->now->line->getBasis()->value,
                'quantity' => [
                    'confirmed' => ['from' => $move->now->quantity->count, 'to' => $move->then->quantity->count],
                    'potential' => ['from' => $move->potentialCountNow, 'to' => $move->potentialCountThen],
                    'reason' => $move->now->quantity->reason,
                ],
                'known' => $move->known,
                'cost' => $move->known ? [
                    'confirmed' => $moved($move->now->confirmedMinor, $move->then->confirmedMinor),
                    'potential' => $moved($move->now->potentialMinor, $move->then->potentialMinor),
                ] : null,
            ]),
            'ceiling' => null === $crossing ? null : self::crossing($crossing, $currency),
        ];
    }

    /** @return Line */
    public function one(BudgetLine $line): array
    {
        return self::line($line, $this->quantityResolver->factsFor($line->getEvent()));
    }

    /** @return Line */
    public static function line(BudgetLine $line, QuantityFacts $facts): array
    {
        $currency = $line->getEvent()->getCurrency();
        $price = $line->getPriceMinor();
        $written = null === $price ? null : Money::written($price, $currency);
        $quantity = self::counted(QuantityResolver::resolve($line->getBasis(), $facts));

        return [
            'id' => $line->getId()->toRfc4122(),
            'label' => $line->getLabel(),
            'category' => $line->getCategory()->value,
            'basis' => $line->getBasis()->value,
            'rate' => CostBasis::Fixed === $line->getBasis() ? null : $written,
            'amount' => CostBasis::Fixed === $line->getBasis() ? $written : null,
            'currency' => $currency,
            'note' => $line->getNote(),
            'notPriced' => $line->isNotPriced(),
            'quantity' => $quantity,
            'createdAt' => $line->getCreatedAt()->format(\DATE_ATOM),
            'updatedAt' => $line->getUpdatedAt()->format(\DATE_ATOM),
            'erased' => CostBasis::PerStaffHour === $line->getBasis() && $facts->staffPayErased,
        ];
    }

    /** @return Crossing */
    private static function crossing(CeilingCrossing $crossing, string $currency): array
    {
        return [
            'category' => $crossing->category?->value,
            'figure' => $crossing->settled ? 'settled' : 'if_all_come',
            'total' => Money::written($crossing->totalMinor, $currency),
            'ceiling' => Money::written($crossing->ceilingMinor, $currency),
        ];
    }

    /** @return Counted */
    private static function counted(Quantity $quantity): array
    {
        return ['count' => $quantity->count, 'source' => $quantity->source->value, 'reason' => $quantity->reason];
    }
}
