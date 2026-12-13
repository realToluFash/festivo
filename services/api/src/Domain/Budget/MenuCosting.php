<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\MenuCost;
use App\Domain\Budget\Model\MenuCostRow;
use App\Domain\Budget\Model\MenuCourseCost;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Domain\Menu\Pick\PicksMenu;
use App\Domain\Menu\Pick\PickSpots;
use App\Entity\Event;
use App\Entity\MenuDish;
use App\Entity\MenuDishVariant;
use App\Repository\MenuDishRepository;
use App\Repository\MenuDishVariantRepository;
use BcMath\Number;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/**
 * A From the menu line's cost (sc-163895), from See picks' states (sc-3909) and each dish's Cost per cover (sc-100). Every guest coming is in one state per course: on a dish, at kitchen's choice, skipped, or with no pick to cost, and a companion not yet named is costed at each course's average as one who has not chosen is. One served a plate no row is for, a set dish with no Everyone variant, is at kitchen's choice, so the Guests column always adds up to everyone coming.
 *
 * @phpstan-import-type Course from PicksMenu
 * @phpstan-import-type Spot from PicksMenu
 */
final readonly class MenuCosting
{
    /** The states a guest has no pick to cost in, each costed at the course's average. */
    private const array AT_AVERAGE = ['none' => 'notChosen', 'host' => 'needsHost', 'changed' => 'menuChanged'];

    public function __construct(
        private PicksMenu $picksMenu,
        private PickSpots $pickSpots,
        private HeadcountCalculator $headcountCalculator,
        private MenuDishRepository $menuDishRepository,
        private MenuDishVariantRepository $menuDishVariantRepository,
    ) {
    }

    /** @param array{held: int, heldBy: array{hostNoReply: int, hostMaybe: int, hostNotComing: int}, ...} $counts sc-99's head counts, whose companions waiting on their guest's answer are in the upper figure alone */
    public function of(Event $event, array $counts): MenuCost
    {
        $waiting = $counts['heldBy']['hostNoReply'] + $counts['heldBy']['hostMaybe'];
        $courses = $this->picksMenu->courses($event);

        if (!Iter\any($courses, static fn (array $course): bool => [] !== $course['dishes'])) {
            return MenuCost::none($waiting);
        }

        $coming = $this->headcountCalculator->coming($event);
        $room = PicksMenu::room($coming);
        $dishCosts = Dict\from_entries(Vec\map($this->menuDishRepository->findOnEvent($event), static fn (MenuDish $dish): array => [$dish->getId()->toRfc4122(), $dish->getCostMinor()]));
        $variantCosts = Dict\from_entries(Vec\map($this->menuDishVariantRepository->findOnEvent($event), static fn (MenuDishVariant $variant): array => [$variant->getId()->toRfc4122(), $variant->getCostMinor()]));

        return self::costed(
            $courses,
            $this->pickSpots->of($event, $room, $courses),
            $dishCosts,
            $variantCosts,
            Iter\count($coming) - Iter\count($room),
            $waiting,
        );
    }

    /** @param list<Course>                       $courses      See picks' courses; one with no dish yet is offered to nobody and is not on the line
     * @param array<string, array<string, Spot>> $spots        by course, then person
     * @param array<string, ?int>                $dishCosts    each dish's Cost per cover
     * @param array<string, ?int>                $variantCosts each variant's Cost */
    public static function costed(array $courses, array $spots, array $dishCosts, array $variantCosts, int $notNamed, int $waiting): MenuCost
    {
        $costed = Vec\map(Vec\filter($courses, static fn (array $course): bool => [] !== $course['dishes']), static fn (array $course): MenuCourseCost => self::course($course, $spots[$course['id']] ?? [], $dishCosts, $variantCosts, $notNamed));
        $priced = Dict\from_entries(Vec\map($costed, static fn (MenuCourseCost $course): array => [$course->id, $course->averagePriced()]));
        $people = [];

        foreach ($spots as $course => $byPerson) {
            foreach ($byPerson as $person => $spot) {
                $people[$person] ??= true;
            }
        }

        $atAverage = ['notChosen' => 0, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => Iter\any($priced, static fn (bool $one): bool => $one) ? $notNamed : 0];

        foreach (Vec\keys($people) as $person) {
            foreach (self::AT_AVERAGE as $state => $part) {
                $atAverage[$part] += Iter\any(
                    $costed,
                    static fn (MenuCourseCost $course): bool => $priced[$course->id] && $state === ($spots[$course->id][$person]['state'] ?? null),
                ) ? 1 : 0;
            }
        }

        return new MenuCost($costed, $atAverage, $waiting, PicksMenu::answered($courses, $spots, Vec\keys($people)), Iter\count($people));
    }

    /** @param Course              $course
     * @param array<string, Spot> $spots
     * @param array<string, ?int> $dishCosts
     * @param array<string, ?int> $variantCosts */
    private static function course(array $course, array $spots, array $dishCosts, array $variantCosts, int $notNamed): MenuCourseCost
    {
        /** @param Closure(Spot): bool $test */
        $count = static function (Closure $test) use ($spots): int {
            $n = 0;

            foreach ($spots as $spot) {
                $n += $test($spot) ? 1 : 0;
            }

            return $n;
        };
        $picked = static fn (array $spot): bool => Iter\contains(['dish', 'defaulted'], $spot['state']);
        $rows = [];
        /** @var list<array{int, int}> $entries each dish's share of the average, as a whole-number fraction */
        $entries = [];
        $missing = [];

        foreach ($course['dishes'] as $dish) {
            if ([] === $dish['variants']) {
                $cost = $dishCosts[$dish['id']] ?? null;
                $rows[] = new MenuCostRow($dish['id'], MenuCostRow::DISH, $dish['name'], null, $dish['id'], $count(static fn (array $spot): bool => $picked($spot) && ($spot['dish'] ?? null) === $dish['id']), $cost);

                if (null === $cost) {
                    $missing[] = $dish['name'];
                } else {
                    $entries[] = [$cost, 1];
                }

                continue;
            }

            $rows[] = new MenuCostRow($dish['id'], MenuCostRow::DISH, $dish['name'], null, $dish['id'], null, null);
            $everyone = [];
            $unpriced = [];

            foreach ($dish['variants'] as $variant) {
                $cost = $variantCosts[$variant['id']] ?? null;
                $rows[] = new MenuCostRow($variant['id'], MenuCostRow::VARIANT, $variant['name'], $dish['name'], $dish['id'], $count(static fn (array $spot): bool => $picked($spot) && ($spot['variant'] ?? null) === $variant['id']), $cost);

                if ('everyone' !== $variant['for']) {
                    continue;
                }

                if (null === $cost) {
                    $unpriced[] = $dish['name'] . ' · ' . $variant['name'];
                } else {
                    $everyone[] = $cost;
                }
            }

            if ([] !== $unpriced) {
                $missing = [...$missing, ...$unpriced];
            } elseif ([] !== $everyone) {
                $entries[] = [Iter\reduce($everyone, static fn (int $sum, int $cost): int => $sum + $cost, 0), Iter\count($everyone)];
            }
        }

        $noneForEveryone = [] === $entries && [] === $missing;
        $priced = [] === $missing && [] !== $entries;
        $over = Iter\reduce($entries, static fn (Number $product, array $entry): Number => $product->mul($entry[1]), new Number(1));
        $onRows = Iter\reduce($rows, static fn (int $sum, MenuCostRow $row): int => $sum + ($row->guests ?? 0), 0);

        return new MenuCourseCost(
            $course['id'],
            $course['name'],
            $rows,
            $count(static fn (array $spot): bool => 'kitchen' === $spot['state']) + $count($picked) - $onRows,
            $count(static fn (array $spot): bool => 'skipped' === $spot['state']),
            $count(static fn (array $spot): bool => 'none' === $spot['state']),
            $count(static fn (array $spot): bool => 'host' === $spot['state']),
            $count(static fn (array $spot): bool => 'changed' === $spot['state']),
            $notNamed,
            $priced ? Iter\reduce($entries, static fn (Number $sum, array $entry): Number => $sum->add($over->div($entry[1], 0)->mul($entry[0])), new Number(0)) : null,
            $priced ? $over->mul(Iter\count($entries)) : null,
            $missing,
            $noneForEveryone,
        );
    }
}
