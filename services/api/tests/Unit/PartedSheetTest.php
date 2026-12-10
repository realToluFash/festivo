<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\ItemReferences;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\PartPage;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Solid;
use App\Domain\Seating\Print\Model\Wording;
use App\Domain\Seating\Print\PartedSheet;
use App\Domain\Seating\Print\PlanKey;
use Closure;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** How a plan too dense for one page is cut into parts (sc-124567), the same in every language (sc-144352). */
final class PartedSheetTest extends TestCase
{
    #[Test]
    public function aWideRoomSplitsSideBySideAndASeatOnTheEdgeBelongsToTheEarlierLetter(): void
    {
        [$cols, $rows, $pages] = $this->parted(2000, 1000, [[1000.0, 500.0], [400.0, 300.0], [1600.0, 700.0]]);

        self::assertSame([2, 1], [$cols, $rows]);
        self::assertSame(['A', 'B'], Vec\map($pages, static fn (PartPage $page): string => $page->cell->letter));
        self::assertSame(['s1', 's2'], Vec\map($pages[0]->own, static fn (PlanItem $item): string => $item->id));
        self::assertSame(['s3'], Vec\map($pages[1]->own, static fn (PlanItem $item): string => $item->id));
    }

    #[Test]
    public function aLongRoomSplitsOneAboveTheOtherOnUprightPagesWithAMatchLineEach(): void
    {
        [$cols, $rows, $pages] = $this->parted(1000, 3000, [[500.0, 400.0], [500.0, 2600.0]]);

        self::assertSame([1, 2], [$cols, $rows]);
        foreach ($pages as $page) {
            self::assertFalse($page->landscape());
            self::assertCount(1, $page->matches);
        }
        self::assertSame('B', $pages[0]->matches[0]->letter);
        self::assertSame('A', $pages[1]->matches[0]->letter);
    }

    #[Test]
    public function everyPartPageDrawsAtOneScaleAndEachItemsReferenceStaysOnItsOwnPage(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        [, , $pages] = $this->parted(2000, 1000, $at);

        self::assertCount(1, Dict\unique(Vec\map($pages, static fn (PartPage $page): string => (string) $page->fit->s)));
        $placed = Vec\flat_map($pages, static fn (PartPage $page): array => Vec\map($page->refs, static fn ($ref): string => $ref->id));
        self::assertCount(20, $placed);
        self::assertCount(20, Dict\unique($placed));
        foreach ($pages as $page) {
            foreach ($page->refs as $ref) {
                self::assertTrue($ref->fits);
            }
        }
    }

    #[Test]
    public function aLanguageWhoseKeysTakeMoreRoomCutsThePlanTheSameWhicheverLanguageReadsIt(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        [$cols, , $alone] = $this->sheet(2000, 1000, $at, []) ?? self::fail('refused');
        $wordy = /** @param list<PlanItem> $own */ static fn (array $own, float $px, float $w, float $h, float $from): Key => self::widened(PlanKey::of($own, [], $px, $w, $h, $from, [], 'Sin sección', 'Mesas, filas y asientos sueltos', 'es'), Iter\count($own) <= 5);

        $first = $this->sheet(2000, 1000, $at, [$wordy]);
        $second = $this->sheet(2000, 1000, $at, [$wordy], true);

        self::assertSame(2, $cols);
        self::assertNotNull($first);
        self::assertNotNull($second);
        self::assertGreaterThan(Iter\count($alone), Iter\count($first[2]), 'a key that holds only 5 items asks for more parts');
        self::assertSame([$first[0], $first[1]], [$second[0], $second[1]], 'the same grid');
        self::assertSame(
            Vec\map($first[2], static fn (PartPage $page): array => [$page->cell->letter, (string) $page->fit->s, Vec\map($page->own, static fn (PlanItem $item): string => $item->id)]),
            Vec\map($second[2], static fn (PartPage $page): array => [$page->cell->letter, (string) $page->fit->s, Vec\map($page->own, static fn (PlanItem $item): string => $item->id)]),
            'each part holds the same items at the same scale',
        );
    }

    #[Test]
    public function aPlanOneLanguageCannotKeyIsRefusedWhicheverLanguageReadsIt(): void
    {
        $at = Vec\map(Vec\range(0, 19), static fn (int $n): array => [100.0 + 190.0 * ($n % 10), 200.0 + 600.0 * Math\div($n, 10)]);
        $never = /** @param list<PlanItem> $own */ static fn (array $own, float $px, float $w, float $h, float $from): Key => self::widened(PlanKey::of($own, [], $px, $w, $h, $from, [], 'Sans section', 'Tables, rangées et places seules', 'fr'), false);

        self::assertNotNull($this->sheet(2000, 1000, $at, []));
        self::assertNull($this->sheet(2000, 1000, $at, [$never]));
        self::assertNull($this->sheet(2000, 1000, $at, [$never], true));
    }

    private static function widened(Key $key, bool $fits): Key
    {
        return new Key($key->px, $key->lead, $key->x0 - 40.0, $key->y0, $key->w + 40.0, $key->refW, $key->nameW, $key->countW, $key->colW, $key->cols, $key->rows, $fits);
    }

    /**
     * @param list<array{float, float}> $at
     *
     * @return array{int, int, list<PartPage>}
     */
    private function parted(int $roomW, int $roomL, array $at): array
    {
        return $this->sheet($roomW, $roomL, $at, []) ?? self::fail('refused');
    }

    /**
     * @param list<array{float, float}>                                      $at
     * @param list<Closure(list<PlanItem>, float, float, float, float): Key> $others other languages' keys, beside English's
     *
     * @return ?array{int, int, list<PartPage>}
     */
    private function sheet(int $roomW, int $roomL, array $at, array $others, bool $otherReads = false): ?array
    {
        $items = Vec\map_with_key($at, static fn (int $n, array $xy): PlanItem => new PlanItem('s' . ($n + 1), null, 'Seat ' . ($n + 1), 'Seat ' . ($n + 1), null, $xy[0], $xy[1], 0, 0, 0, [new Point(0.0, 0.0)], '0/1'));
        $refs = ItemReferences::of($items, 'en');
        $solids = Dict\from_entries(Vec\map($items, static fn (PlanItem $item): array => [$item->id, Solid::boxed(Box::around($item->x, $item->y, 44.0, 44.0))]));
        $english = new Wording($items, $refs, static fn (array $own, float $px, float $w, float $h, float $from): Key => PlanKey::of($own, $refs, $px, $w, $h, $from, [], 'No section', 'Tables, rows and seats', 'en'));
        $wordings = [];
        foreach ($others as $keyAt) {
            $wordings[] = new Wording($items, $refs, $keyAt);
        }
        $sheet = new PartedSheet(
            $otherReads ? [...$wordings, $english] : [$english, ...$wordings],
            $solids,
            $roomW,
            $roomL,
            static fn (float $w): float => 92.0,
            static fn (float $w): float => 108.0,
            static fn (string $letter): string => 'Part ' . $letter,
        );

        return $sheet->layout(595.28, 841.89);
    }
}
