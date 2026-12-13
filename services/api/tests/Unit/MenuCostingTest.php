<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Budget\MenuCosting;
use App\Domain\Budget\Model\MenuCost;
use App\Domain\Budget\Model\MenuCostRow;
use App\Domain\Budget\Model\MenuCourseCost;
use App\Domain\Menu\Pick\PicksMenu;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\Math;
use Psl\Vec;

/**
 * @phpstan-import-type Course from PicksMenu
 * @phpstan-import-type Dish from PicksMenu
 * @phpstan-import-type Variant from PicksMenu
 * @phpstan-import-type Spot from PicksMenu
 */
final class MenuCostingTest extends TestCase
{
    /** @var array<string, ?int> */
    private array $dishCosts = [];

    /** @var array<string, ?int> */
    private array $variantCosts = [];

    #[Test]
    public function theMainsExampleCostsEveryoneComingAndTheExtraHeadsAtTheCoursesAverage(): void
    {
        $menu = $this->costed(
            [self::course('mains', [$this->dish('a', 4200), $this->dish('b', 4800), $this->dish('c', 5500)])],
            ['mains' => [...self::on('b', 100), ...self::on('a', 37), ...self::in('kitchen', 10), ...self::in('none', 20)]],
        );
        $mains = $menu->courses[0];

        self::assertSame([480000, 155400], [$mains->rows[1]->subtotalMinor(), $mains->rows[0]->subtotalMinor()]);
        self::assertSame([48333, 96667, 4833], [$mains->atAverage(10), $mains->atAverage(20), $mains->averageMinor()]);
        self::assertSame('780400', (string) $menu->confirmedMinor());
        self::assertSame('852900', (string) $menu->potentialMinor(15));
        self::assertSame(['notChosen' => 20, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => 0], $menu->atAverage);
        self::assertSame([147, 167], [$menu->answered, $menu->room]);
    }

    #[Test]
    public function aDishWithVariantsEntersOnceAtItsEveryoneVariantsMeanAndItsChildrensVariantStaysOut(): void
    {
        $menu = $this->costed(
            [self::course('mains', [$this->dish('a', 4200), $this->dish('b', 4800), $this->dish('d', null, [$this->variant('d1', 5000), $this->variant('d2', 6000), $this->variant('d3', 2000, children: true)])])],
            ['mains' => self::in('kitchen', 10)],
        );

        self::assertSame('48333', (string) $menu->confirmedMinor());
        self::assertSame([MenuCostRow::DISH, null], [$menu->courses[0]->rows[2]->kind, $menu->courses[0]->rows[2]->guests]);
    }

    #[Test]
    public function aMeanThatIsNotWholeIsNeverRoundedBeforeTheSubtotalIs(): void
    {
        $menu = $this->costed(
            [self::course('mains', [$this->dish('a', 1000), $this->dish('d', null, [$this->variant('d1', 1001), $this->variant('d2', 1002)])])],
            ['mains' => self::in('kitchen', 4)],
        );

        self::assertSame('4003', (string) $menu->confirmedMinor());
    }

    #[Test]
    public function aMeanOfThreeVariantsIsKeptWholeSoAnExactHalfRoundsUp(): void
    {
        $menu = $this->costed(
            [self::course('mains', [$this->dish('a', 4800), $this->dish('d', null, [$this->variant('d1', 5000), $this->variant('d2', 5000), $this->variant('d3', 5001)])])],
            ['mains' => self::in('kitchen', 3)],
        );

        self::assertSame('14701', (string) $menu->confirmedMinor());
        self::assertSame([24501, 44102], [$menu->courses[0]->atAverage(5), $menu->courses[0]->atAverage(9)]);
    }

    #[Test]
    public function aSetDishWithOnlyAChildrensVariantLeavesEveryoneOutAndSaysSo(): void
    {
        $menu = $this->costed(
            [self::course('mains', [$this->dish('kids', null, [$this->variant('k1', 400, children: true)])])],
            ['mains' => self::on('kids', 167)],
        );
        $mains = $menu->courses[0];

        self::assertTrue($mains->noneForEveryone);
        self::assertSame(0, $mains->subtotalMinor());
        self::assertSame([167], Vec\map($menu->coursesLeftOut(), static fn (MenuCourseCost $course): int => $course->atAverageGuests()));
    }

    #[Test]
    public function aCoursesGuestsAddUpToEveryoneComingInEveryStateSeePicksReturns(): void
    {
        $menu = $this->costed(
            [
                self::course('mains', [$this->dish('a', 4200), $this->dish('d', null, [$this->variant('d1', 5000), $this->variant('d2', 900, children: true)])]),
                self::course('set', [$this->dish('kids', null, [$this->variant('k1', 400, children: true)])]),
            ],
            [
                'mains' => [
                    ...self::on('a', 2, 'p'),
                    ...Dict\map(self::on('d', 2, 'q', 'd1'), static fn (array $spot): array => [...$spot, 'state' => 'defaulted']),
                    ...self::on('d', 1, 'r', 'd2'),
                    ...self::in('kitchen', 1, 's'),
                    ...self::in('skipped', 1, 's'),
                    ...self::in('none', 1, 's'),
                    ...self::in('host', 1, 's'),
                    ...self::in('changed', 1, 's'),
                ],
                'set' => [...self::on('kids', 5, 'p'), ...self::in('host', 5, 't')],
            ],
            notNamed: 2,
        );

        foreach ($menu->courses as $course) {
            $guests = Vec\map($course->rows, static fn (MenuCostRow $row): int => $row->guests ?? 0);

            self::assertSame(12, Math\sum([...$guests, $course->kitchen, $course->skipped, $course->notChosen, $course->needsHost, $course->menuChanged, $course->notNamed]), $course->id);
        }
    }

    #[Test]
    public function anUnpricedDishLeavesItsGuestsOutAndTheCoursesAverageUnpriced(): void
    {
        $menu = $this->costed(
            [
                self::course('mains', [$this->dish('a', 4200)]),
                self::course('desserts', [$this->dish('tart', null), $this->dish('sorbet', null), $this->dish('cake', 800)]),
            ],
            [
                'mains' => [...self::on('a', 10, 'p'), ...self::in('none', 2, 'q')],
                'desserts' => [
                    ...Dict\map(Dict\take(self::on('a', 10, 'p'), 6), static fn (): array => ['state' => 'dish', 'dish' => 'tart', 'variant' => null]),
                    ...Dict\map(Dict\drop(self::on('a', 10, 'p'), 6), static fn (): array => ['state' => 'dish', 'dish' => 'cake', 'variant' => null]),
                    ...self::in('none', 2, 'q'),
                ],
            ],
            notNamed: 3,
            waiting: 4,
        );
        $desserts = $menu->courses[1];

        self::assertSame(['tart', 'sorbet'], $desserts->missing);
        self::assertFalse($desserts->averagePriced());
        self::assertSame(3200, $desserts->subtotalMinor());
        self::assertSame(42000 + 2 * 4200 + 3 * 4200 + 3200, (int) (string) $menu->confirmedMinor());
        self::assertSame(['notChosen' => 2, 'needsHost' => 0, 'menuChanged' => 0, 'notNamed' => 3], $menu->atAverage);
        self::assertSame([['tart', 6]], Vec\map($desserts->unpricedRows(), static fn (MenuCostRow $row): array => [$row->name, $row->guests]));
        self::assertSame([5], Vec\map($menu->coursesLeftOut(), static fn (MenuCourseCost $course): int => $course->atAverageGuests()));
        self::assertFalse($menu->everyAveragePriced());
        self::assertSame(4, $menu->waiting);
    }

    #[Test]
    public function aCourseWhoseEveryDishIsForChildrenHasNoAverageAndSaysSo(): void
    {
        $menu = $this->costed(
            [self::course('desserts', [$this->dish('v', null, [$this->variant('v1', 400, children: true)])])],
            ['desserts' => [...self::on('v', 5, 'c', 'v1'), ...self::in('kitchen', 2)]],
        );
        $desserts = $menu->courses[0];

        self::assertTrue($desserts->noneForEveryone);
        self::assertSame([], $desserts->missing);
        self::assertSame(2000, $desserts->subtotalMinor());
    }

    #[Test]
    public function aCourseWithNoDishIsNotOnTheLineAndNoMenuCostsNothing(): void
    {
        $menu = $this->costed([self::course('empty', [])], ['empty' => self::in('none', 3)]);

        self::assertFalse($menu->hasMenu());
        self::assertSame(['0', '0'], [(string) $menu->confirmedMinor(), (string) $menu->potentialMinor(10)]);
    }

    /** @param list<Course>                       $courses
     * @param array<string, array<string, Spot>> $spots */
    private function costed(array $courses, array $spots, int $notNamed = 0, int $waiting = 0): MenuCost
    {
        return MenuCosting::costed($courses, $spots, $this->dishCosts, $this->variantCosts, $notNamed, $waiting);
    }

    /** @param list<Dish> $dishes
     * @return Course */
    private static function course(string $id, array $dishes): array
    {
        return ['id' => $id, 'name' => $id, 'answer' => 'each', 'skippable' => true, 'picksClose' => null, 'default' => null, 'dishes' => $dishes];
    }

    /** @param list<Variant> $variants
     * @return Dish */
    private function dish(string $id, ?int $cost, array $variants = []): array
    {
        $this->dishCosts[$id] = $cost;

        return ['id' => $id, 'name' => $id, 'allergens' => [], 'diets' => [], 'variants' => $variants, 'choices' => []];
    }

    /** @return Variant */
    private function variant(string $id, ?int $cost, bool $children = false): array
    {
        $this->variantCosts[$id] = $cost;

        return ['id' => $id, 'name' => $id, 'for' => $children ? 'children' : 'everyone', 'allergens' => [], 'diets' => []];
    }

    /** @return array<string, Spot> */
    private static function on(string $dish, int $guests, string $prefix = '', ?string $variant = null): array
    {
        return Dict\from_keys(Vec\map(Vec\range(1, $guests), static fn (int $n): string => $prefix . $dish . $n), static fn (): array => ['state' => 'dish', 'dish' => $dish, 'variant' => $variant]);
    }

    /** @return array<string, Spot> */
    private static function in(string $state, int $guests, string $prefix = ''): array
    {
        return Dict\from_keys(Vec\map(Vec\range(1, $guests), static fn (int $n): string => $prefix . $state . $n), static fn (): array => ['state' => $state]);
    }
}
