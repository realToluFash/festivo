<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\EventRole;
use App\Enum\Permission;
use App\Enum\SeededRole;
use App\Http\Access\Grants;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Vec;

/** sc-196770: the Change guest fixture's redacted member, made locally because no production role makes it. */
final class FixtureGrantsTest extends TestCase
{
    #[Test]
    public function noRoleOrLevelManagesMessagesWithoutManagingGuests(): void
    {
        $held = [
            ...Vec\map(SeededRole::cases(), static fn (SeededRole $role): array => $role->defaults()),
            ...Vec\map(EventRole::cases(), static fn (EventRole $role): array => $role->permissions()),
        ];

        self::assertFalse(Iter\any($held, static fn (array $permissions): bool => Iter\contains($permissions, Permission::MessagesManage) && !Iter\contains($permissions, Permission::GuestsManage)));
    }

    #[Test]
    public function canViewWithManageMessagesAddedKeepsItsLevelAndStillReadsNoAddresses(): void
    {
        $grants = Grants::onEvent(EventRole::CanView)->alsoHolding([Permission::MessagesManage]);

        self::assertSame(
            [true, true, true, false],
            [
                $grants->holds(Permission::MessagesRead),
                $grants->holds(Permission::MessagesManage),
                $grants->holds(Permission::GuestsRead),
                $grants->holds(Permission::GuestsManage),
            ],
        );
        self::assertSame(EventRole::CanView, $grants->eventRole());
    }

    #[Test]
    public function anAddedChangeStaysBehindTheReadOnlyRule(): void
    {
        $grants = Grants::onEvent(EventRole::CanView)->readingOnly()->alsoHolding([Permission::MessagesManage]);

        self::assertTrue($grants->holds(Permission::MessagesManage));
        self::assertFalse($grants->allows(Permission::MessagesManage));
    }
}
