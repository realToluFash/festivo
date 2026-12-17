<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\InstrumentSans;
use App\Domain\Seating\Print\ItemReferences;
use App\Domain\Seating\Print\KeyedSheet;
use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\PlanItem;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\PlanKey;
use App\Enum\ErrorCode;
use App\Enum\TableShape;
use App\Http\Exception\ApiException;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** What each table, row and seat carries on a crowded Floor plan, and how the key sets a long name (sc-111738). */
final class PrintReferencesTest extends TestCase
{
    #[Test]
    public function tableOneToTableOneHundredAndTwentyCarryTheNumbersTheirNamesEndWith(): void
    {
        $refs = ItemReferences::of(Vec\map(Vec\range(1, 120), fn (int $n): PlanItem => $this->table('t' . $n, 'Table ' . $n)), 'en');

        foreach (Vec\range(1, 120) as $n) {
            self::assertSame((string) $n, $refs['t' . $n]);
        }
    }

    #[Test]
    public function tablesNamedOneToOneHundredAndTwentyCarryOnlyTheirOwnNames(): void
    {
        $refs = ItemReferences::of(Vec\map(Vec\range(1, 120), fn (int $n): PlanItem => $this->table('t' . $n, (string) $n)), 'en');

        foreach (Vec\range(1, 120) as $n) {
            self::assertSame((string) $n, $refs['t' . $n]);
        }
    }

    #[Test]
    public function tableFiveRenamedTwelveCarriesTwelveAndTableTwelveCarriesFive(): void
    {
        $refs = ItemReferences::of(Vec\map(Vec\range(1, 120), fn (int $n): PlanItem => $this->table('t' . $n, 5 === $n ? '12' : 'Table ' . $n)), 'en');

        self::assertSame('12', $refs['t5']);
        self::assertSame('5', $refs['t12']);
        self::assertSame('13', $refs['t13']);
    }

    #[Test]
    public function noReferenceIsAnotherItemsNameAndEachItemHasItsOwn(): void
    {
        $items = [
            $this->table('a', 'Table 12'),
            $this->table('b', '12'),
            $this->table('c', 'Top table'),
            $this->table('d', '1'),
            $this->table('e', 'Garden 12'),
        ];

        $refs = ItemReferences::of($items, 'en');

        self::assertSame('12', $refs['b']);
        self::assertSame('1', $refs['d']);
        self::assertSame(['2', '3', '4'], [$refs['e'], $refs['a'], $refs['c']], 'the last step goes in name order: Garden 12, Table 12, Top table');
        self::assertCount(5, Vec\unique(Vec\values($refs)));
    }

    #[Test]
    public function aTableAndASingleSeatThatShareANameBothCarryIt(): void
    {
        $seat = new PlanItem('s', null, 'B7', 'B7', null, 0.0, 0.0, 0, 0, 0, [new Point(0.0, 0.0)], '0/1');

        $refs = ItemReferences::of([$this->table('t', 'B7'), $seat], 'en');

        self::assertSame(['t' => 'B7', 's' => 'B7'], $refs);
    }

    #[Test]
    public function aNameWiderThanThreeDigitsTakesANumberNotItsName(): void
    {
        $refs = ItemReferences::of([$this->table('a', 'Bride'), $this->table('b', 'W')], 'en');

        self::assertSame(['b' => 'W', 'a' => '1'], $refs);
    }

    #[Test]
    public function aLongNameWrapsWholeAtItsSpacesAndAfterAHyphenAndReadsBackAsTyped(): void
    {
        $name = 'The Adeyemi, Okonkwo and Fernández-Silva families with the bridesmaids from Lisbon';
        $most = 6 * 7.5;

        $lines = PlanKey::wrapWhole($name, $most, 7.5);

        self::assertGreaterThan(1, Iter\count($lines));
        self::assertSame($name, Str\join($lines, ''));
        self::assertContains('Fernández-', Vec\map($lines, static fn (string $line): string => Str\trim($line)));
        foreach ($lines as $line) {
            self::assertLessThanOrEqual($most, InstrumentSans::medium(Str\trim($line), 7.5), $line);
        }
    }

    #[Test]
    #[TestWith([8.0])]
    #[TestWith([7.5])]
    #[TestWith([7.0])]
    public function aKeyNameBreaksWhereItPrintsInMediumWithNothingAddedOnTop(float $px): void
    {
        $most = 6 * $px;

        self::assertSame(['Bridesmaids'], PlanKey::wrapWhole('Bridesmaids', $most, $px), 'no wider than 6 em in Medium, so not broken inside the word');
        self::assertSame(['Ẹbí Ọláṣẹ̀ṣẹ̀'], PlanKey::wrapWhole('Ẹbí Ọláṣẹ̀ṣẹ̀', $most, $px), 'ẹ, ọ and ṣ at Noto Sans Medium\'s widths');
        self::assertSame(['Ẹgbẹ́ aláṣọ'], PlanKey::wrapWhole('Ẹgbẹ́ aláṣọ', $most, $px));
        self::assertSame(['Ọ̀rẹ́ ọkọ ', 'ìyàwó'], PlanKey::wrapWhole('Ọ̀rẹ́ ọkọ ìyàwó', $most, $px));
        self::assertSame(['Adeyemi-', 'Okonkwo'], PlanKey::wrapWhole('Adeyemi-Okonkwo', $most, $px));
        self::assertSame(['家人桌'], PlanKey::wrapWhole('家人桌', $most, $px));
    }

    #[Test]
    public function theNameColumnIsAsWideAsItsLongestLineInMediumAndAScriptNeitherFaceCoversKeepsItsOldMeasureWithoutTheSixPercent(): void
    {
        $items = [$this->table('a', 'Bridesmaids'), $this->table('b', 'Ọ̀rẹ́ ọkọ ìyàwó'), $this->table('c', '家人桌')];
        $refs = ItemReferences::of($items, 'en');

        $key = PlanKey::of($items, $refs, 8.0, 595.28, 841.89, 60.0, [], 'No section', 'Tables, rows and seats', 'en');

        self::assertEqualsWithDelta(InstrumentSans::medium('Bridesmaids', 8.0), $key->nameW, 1e-9);
        self::assertEqualsWithDelta(3 * 8.0, InstrumentSans::medium('家人桌', 8.0), 1e-9, 'a whole em each, nothing on top');
        self::assertEqualsWithDelta(0.75 * 8.0, InstrumentSans::medium('ب', 8.0), 1e-9);
    }

    #[Test]
    public function aKeyThatLeavesNoRoomForThePlanIsRefusedAsTooDense(): void
    {
        $seats = Vec\map(Vec\range(1, 800), static fn (int $n): PlanItem => new PlanItem('s' . $n, null, 'Seat ' . $n, 'Seat ' . $n, null, 0.0, 0.0, 0, 0, 0, [new Point(0.0, 0.0)], '0/1'));
        $refs = ItemReferences::of($seats, 'en');
        $sheet = new KeyedSheet($seats, $refs, [], 6000, 4000, 60.0, 60.0, static fn (): array => []);

        try {
            $sheet->layout(static fn (float $px): Key => PlanKey::of($seats, $refs, $px, 595.28, 841.89, 60.0, [], 'No section', 'Tables, rows and seats', 'en'), 595.28, 841.89);
            self::fail('A key that leaves the plan no room made a sheet.');
        } catch (ApiException $refused) {
            self::assertSame(ErrorCode::SeatingPlanTooDense, $refused->errorCode);
            self::assertSame(409, $refused->getCode());
        }
    }

    private function table(string $id, string $name): PlanItem
    {
        return new PlanItem($id, TableShape::Round, $name, $name, null, 0.0, 0.0, 0, 180, 180, [], '0/10');
    }
}
