<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\MatchLinePlacement;
use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\PartCell;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Ref;
use App\Domain\Seating\Print\Model\Solid;
use App\Domain\Seating\Print\PartedSheet;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Vec;

/** Where a match line's name sits along its edge (sc-149337), as the design demo's printParts.test.ts has it. */
final class MatchLinePlacementTest extends TestCase
{
    private const array ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];

    #[Test]
    public function itSitsAtTheEdgesMiddleWhenNothingIsThere(): void
    {
        self::assertSpot(0.5, self::spotOf([]));
    }

    #[Test]
    public function itSlidesPastAReferencesLineToTheNextSpotInOrder(): void
    {
        self::assertSpot(0.4, self::spotOf([self::lineAt(0.5)]));
        self::assertSpot(0.6, self::spotOf([self::lineAt(0.5), self::lineAt(0.4)]));
    }

    #[Test]
    public function itSlidesPastAReference(): void
    {
        self::assertSpot(0.4, self::spotOf([self::ref(new Box(304, self::at(0.5) - 4, 312, self::at(0.5) + 4))]));
    }

    #[Test]
    public function itPrefersASpotClearOfThePartsOwnSeatsTooAmongThoseClearOfTheReferences(): void
    {
        self::assertSpot(0.6, self::spotOf([self::lineAt(0.5)], [self::seatAt(0.4)]));
    }

    #[Test]
    public function itTakesTheFirstSpotClearOfTheReferencesWhenEveryOneOfThemHasASeatUnderIt(): void
    {
        $seats = Vec\map(self::ALONG, self::seatAt(...));

        self::assertSpot(0.4, self::spotOf([self::lineAt(0.5)], $seats));
        self::assertSpot(0.5, self::spotOf([], $seats));
    }

    #[Test]
    public function anEdgeWithNoSpotClearOfAReferencesLineHasNoPlaceForIt(): void
    {
        $x = 300 + PartedSheet::BLEED / 2;
        $along = self::ref(new Box(150, 296, 160, 304), [new Point($x, 90), new Point($x, 510)]);

        self::assertNull(self::spotOf([$along]));
        self::assertNull(self::spotOf([$along], Vec\map(self::ALONG, self::seatAt(...))));
    }

    #[Test]
    public function theWidestLanguagesNameTakesTheSpotWhicheverLanguageReadsIt(): void
    {
        $near = [self::ref(new Box(304, self::at(0.5) + 18, 312, self::at(0.5) + 26))];

        self::assertSpot(0.5, self::spotOf($near, [], ['Part ']), '"Part B" alone clears the reference');
        self::assertSpot(0.4, self::spotOf($near, [], ['Partie ']), '"Partie B" does not');
        self::assertSpot(0.4, self::spotOf($near, [], ['Part ', 'Parte ', 'Partie ']));
        self::assertSpot(0.4, self::spotOf($near, [], ['Partie ', 'Part ', 'Parte ']));
    }

    private static function assertSpot(float $expected, ?float $spot, string $message = ''): void
    {
        self::assertNotNull($spot, $message);
        self::assertEqualsWithDelta($expected, $spot, 0.001, $message);
    }

    /**
     * @param list<Ref>              $refs
     * @param list<Solid>            $seats
     * @param non-empty-list<string> $names each language's word before the letter
     *
     * @return ?float how far down Part A's right edge the name of Part B sits
     */
    private static function spotOf(array $refs, array $seats = [], array $names = ['Part ']): ?float
    {
        $placement = new MatchLinePlacement(Vec\map($names, static fn (string $name) => static fn (string $letter): string => $name . $letter));
        $matches = $placement->place(new PartCell('A', 0, 0, new Box(0, 0, 3000, 4000)), 2, 1, new Box(100, 100, 300, 500), $refs, ...$seats);

        return null === $matches ? null : ($matches[0]->label->y - 100) / 400;
    }

    private static function at(float $t): float
    {
        return 100 + 400 * $t;
    }

    private static function lineAt(float $t): Ref
    {
        return self::ref(new Box(150, self::at($t) - 4, 160, self::at($t) + 4), [new Point(160, self::at($t)), new Point(300 + PartedSheet::BLEED, self::at($t))]);
    }

    private static function seatAt(float $t): Solid
    {
        return Solid::round(300 + PartedSheet::BLEED / 2, self::at($t), 3);
    }

    /** @param ?list<Point> $leader */
    private static function ref(Box $box, ?array $leader = null): Ref
    {
        return new Ref('r', '1', 8, $box, false, true, $leader);
    }
}
