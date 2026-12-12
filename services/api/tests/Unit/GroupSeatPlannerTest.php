<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\AutoSeat\GroupSeatPlanner;
use App\Tests\Fixtures\AutoSeatFloor;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** Auto-seat by group's rules on a fixed plan and guest list (sc-4019). */
final class GroupSeatPlannerTest extends TestCase
{
    #[Test]
    public function nobodyAlreadySeatedMovesAndOnlyFreeUsableChairsAreProposed(): void
    {
        $tables = [AutoSeatFloor::table('t1', 6, free: [3, 4, 5, 6], seated: ['x', 'y'])];

        $placed = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('a', 4)])['placed'];

        self::assertSame([3, 4, 5, 6], Vec\map($placed, static fn (array $one): int => $one['seat']));
        self::assertSame([], Vec\filter($placed, static fn (array $one): bool => Iter\contains(['x', 'y'], $one['guestId'])));
    }

    #[Test]
    public function aPartyIsNeverSplitAndOneThatFitsNowhereIsLeftOverWithTheReason(): void
    {
        $tables = [AutoSeatFloor::table('t1', 6, free: [1, 2, 4, 5])];

        $done = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('a', 3)]);

        self::assertSame([], $done['placed']);
        self::assertSame([['guestId' => 'a', 'size' => 3, 'reason' => 'together']], $done['left']);
    }

    #[Test]
    public function aPartyRunsRoundTheTablePastItsLastChair(): void
    {
        $tables = [AutoSeatFloor::table('t1', 6, free: [1, 5, 6])];

        $placed = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('a', 3)])['placed'];

        self::assertSame([1, 5, 6], Vec\map($placed, static fn (array $one): int => $one['seat']));
    }

    #[Test]
    public function aHeadTablesEndsDoNotMeetSoAPartyNeverRunsFromItsLastChairToItsFirst(): void
    {
        $tables = [AutoSeatFloor::table('head', 4, free: [1, 4], wraps: false)];

        $done = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('a', 2)]);

        self::assertSame([], $done['placed']);
        self::assertSame([['guestId' => 'a', 'size' => 2, 'reason' => 'together']], $done['left']);
    }

    #[Test]
    public function anApartNoteIsNeverBrokenAndIsTheReasonWhenEveryTableWithRoomBreaksIt(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4, free: [2, 3, 4], seated: ['kwame']), AutoSeatFloor::table('t2', 4)];
        $amaka = AutoSeatFloor::party('amaka', 1, apart: ['kwame']);

        self::assertSame('t2', GroupSeatPlanner::propose($tables, [$amaka])['placed'][0]['tableId']);

        $done = GroupSeatPlanner::propose([$tables[0]], [$amaka]);
        self::assertSame([['guestId' => 'amaka', 'size' => 1, 'reason' => 'apart']], $done['left']);
    }

    #[Test]
    public function anApartNoteHoldsAgainstSomeoneProposedEarlierInTheSameRun(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4)];

        $placed = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('kwame', 2), AutoSeatFloor::party('amaka', 1, apart: ['kwame'])])['placed'];

        self::assertSame(['kwame' => 't1', 'kwame+1' => 't1', 'amaka' => 't2'], self::tableOf($placed));
    }

    #[Test]
    public function aGuestWhoNeedsAnExitSitsOnlyAtATableNearOneOrIsLeftOver(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, nearExit: true)];
        $marta = AutoSeatFloor::party('marta', 1, exit: true);

        self::assertSame('t2', GroupSeatPlanner::propose($tables, [$marta])['placed'][0]['tableId']);
        self::assertSame('exit', GroupSeatPlanner::propose([$tables[0]], [$marta])['left'][0]['reason']);
    }

    #[Test]
    public function aGuestWhoNeedsAWheelchairSpaceIsGivenOne(): void
    {
        $tables = [AutoSeatFloor::table('t1', 6), AutoSeatFloor::table('t2', 6, wheelchair: [4])];
        $party = AutoSeatFloor::party('ada', 2, wheelchair: ['ada+1']);

        $placed = GroupSeatPlanner::propose($tables, [$party])['placed'];

        self::assertContains(['tableId' => 't2', 'seat' => 4, 'guestId' => 'ada+1'], $placed);
        self::assertSame('wheelchair', GroupSeatPlanner::propose([$tables[0]], [$party])['left'][0]['reason']);
    }

    #[Test]
    public function aGroupTakesTheFewestTablesRatherThanFillingTheFirstOne(): void
    {
        $tables = [AutoSeatFloor::table('t1', 10, free: [1, 2, 3]), AutoSeatFloor::table('t2', 10)];
        $work = [AutoSeatFloor::party('a', 3, group: 'work'), AutoSeatFloor::party('b', 3, group: 'work'), AutoSeatFloor::party('c', 2, group: 'work')];

        $placed = GroupSeatPlanner::propose($tables, $work)['placed'];

        self::assertSame(['t2'], Vec\unique(Vec\values(self::tableOf($placed))));
    }

    #[Test]
    public function theBiggestGroupGoesFirstAndPartiesInNoGroupLast(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4), AutoSeatFloor::table('t3', 4)];
        $parties = [AutoSeatFloor::party('loose', 2), AutoSeatFloor::party('work', 2, group: 'w'), AutoSeatFloor::party('bride1', 2, group: 'b'), AutoSeatFloor::party('bride2', 2, group: 'b')];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $parties)['placed']);

        self::assertSame(['t1', 't1', 't2', 't2'], [$where['bride1'], $where['bride2'], $where['work'], $where['loose']]);
    }

    #[Test]
    public function aTogetherNoteIsHonouredWhereItFits(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, free: [2, 3, 4], seated: ['tomas'])];

        $placed = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('lucia', 1, together: ['tomas'])])['placed'];

        self::assertSame('t2', $placed[0]['tableId']);
    }

    #[Test]
    public function aTogetherNoteBeatsTheTableTheGroupFilledFirst(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4)];
        $family = [AutoSeatFloor::party('obi', 3, group: 'family'), AutoSeatFloor::party('bisi', 2, group: 'family'), AutoSeatFloor::party('tola', 1, group: 'family', together: ['bisi'])];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t1', 't2', 't2'], [$where['obi'], $where['bisi'], $where['tola']]);
    }

    #[Test]
    public function aTogetherNoteDoesNotCostTheGroupAnExtraTable(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, free: [2, 3, 4], seated: ['zed'])];
        $family = [AutoSeatFloor::party('obi', 3, group: 'family'), AutoSeatFloor::party('tola', 1, group: 'family', together: ['zed'])];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t1', 't1'], [$where['obi'], $where['tola']]);
    }

    #[Test]
    public function aTogetherNoteDoesNotCostTheGroupAnExtraTableWhenTheGroupsTablesAreFull(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, free: [2, 3, 4], seated: ['zed']), AutoSeatFloor::table('t3', 4)];
        $family = [AutoSeatFloor::party('obi', 3, group: 'family'), AutoSeatFloor::party('tola', 2, group: 'family', together: ['zed']), AutoSeatFloor::party('ada', 2, group: 'family')];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t1', 't3', 't3'], [$where['obi'], $where['tola'], $where['ada']]);
    }

    #[Test]
    public function aTogetherNoteBeatsATableTheGroupIsUsingWhenItCostsNoExtraTable(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 6, free: [2, 3, 4, 5, 6], seated: ['zed'])];
        $family = [AutoSeatFloor::party('obi', 2, group: 'family'), AutoSeatFloor::party('tola', 2, group: 'family', together: ['zed']), AutoSeatFloor::party('ada', 2, group: 'family')];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t1', 't2', 't1'], [$where['obi'], $where['tola'], $where['ada']]);
    }

    #[Test]
    public function theGroupsFirstPartyTakesItsPartnersTableOnlyWhenTheRestStillFitsAsTightly(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, free: [2, 3, 4], seated: ['zed'])];
        $family = [AutoSeatFloor::party('obi', 3, group: 'family', together: ['zed']), AutoSeatFloor::party('tola', 1, group: 'family')];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t1', 't1'], [$where['obi'], $where['tola']]);
    }

    #[Test]
    public function theGroupsFirstPartyTakesItsPartnersTableWhenItCostsNoExtraTable(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 6, free: [2, 3, 4, 5, 6], seated: ['zed'])];
        $family = [AutoSeatFloor::party('obi', 3, group: 'family', together: ['zed']), AutoSeatFloor::party('tola', 1, group: 'family')];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $family)['placed']);

        self::assertSame(['t2', 't2'], [$where['obi'], $where['tola']]);
    }

    #[Test]
    public function aTogetherNoteBeatsAnotherLoosePartysTableThatHasRoom(): void
    {
        $tables = [AutoSeatFloor::table('t1', 4), AutoSeatFloor::table('t2', 4, free: [2, 3, 4], seated: ['zed'])];
        $loose = [AutoSeatFloor::party('obi', 3), AutoSeatFloor::party('tola', 1, together: ['zed'])];

        $where = self::tableOf(GroupSeatPlanner::propose($tables, $loose)['placed']);

        self::assertSame(['t1', 't2'], [$where['obi'], $where['tola']]);
    }

    #[Test]
    public function tablesFillInTheOrderGivenWhichIsTheRoomsReadingOrder(): void
    {
        $tables = [AutoSeatFloor::table('top-left', 2), AutoSeatFloor::table('top-right', 2), AutoSeatFloor::table('bottom', 2)];

        $placed = GroupSeatPlanner::propose($tables, [AutoSeatFloor::party('a', 2), AutoSeatFloor::party('b', 2), AutoSeatFloor::party('c', 2)])['placed'];

        self::assertSame(['a' => 'top-left', 'a+1' => 'top-left', 'b' => 'top-right', 'b+1' => 'top-right', 'c' => 'bottom', 'c+1' => 'bottom'], self::tableOf($placed));
    }

    #[Test]
    public function theSamePlanAndGuestListGiveTheSameProposal(): void
    {
        [$tables, $parties] = AutoSeatFloor::wedding(120, 14);

        self::assertSame(GroupSeatPlanner::propose($tables, $parties), GroupSeatPlanner::propose($tables, $parties));
    }

    #[Test]
    public function fiveHundredGuestsAtSixtyTablesAreProposedInUnderThreeSeconds(): void
    {
        [$tables, $parties] = AutoSeatFloor::wedding(500, 60);
        $started = \hrtime(true);

        $done = GroupSeatPlanner::propose($tables, $parties);

        self::assertLessThan(3.0, (\hrtime(true) - $started) / 1e9);
        self::assertGreaterThan(400, Iter\count($done['placed']));
    }

    #[Test]
    public function fiveHundredGuestsInOneGroupWithNotesForSeatedGuestsAreProposedInUnderThreeSeconds(): void
    {
        $tables = Vec\map(Vec\range(1, 60), static fn (int $t): array => AutoSeatFloor::table('t' . $t, 10, free: Vec\range(2, 10), seated: ['s' . $t]));
        $parties = Vec\map(Vec\range(0, 233), static fn (int $n): array => AutoSeatFloor::party('g' . $n, [1, 2, 2, 3, 4, 1, 2][$n % 7], group: 'family', together: ['s' . (($n * 7) % 60 + 1)]));
        $started = \hrtime(true);

        $done = GroupSeatPlanner::propose($tables, $parties);

        self::assertLessThan(3.0, (\hrtime(true) - $started) / 1e9);
        self::assertGreaterThan(400, Iter\count($done['placed']));
    }

    /**
     * @param list<array{tableId: string, seat: int, guestId: string}> $placed
     *
     * @return array<string, string>
     */
    private static function tableOf(array $placed): array
    {
        return Dict\from_entries(Vec\map($placed, static fn (array $one): array => [$one['guestId'], $one['tableId']]));
    }
}
