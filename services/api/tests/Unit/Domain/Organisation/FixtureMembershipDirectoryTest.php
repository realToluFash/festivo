<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Organisation;

use App\Domain\Organisation\FixtureMembershipDirectory;
use App\Entity\User;
use App\Enum\AccountOrigin;
use App\Enum\Permission;
use App\Http\Access\Grants;
use App\Tests\Double\CanViewOnEveryEvent;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Uid\Uuid;

/** sc-196770: the redacted member is Can view on the fixture event, with Manage messages added there alone. */
final class FixtureMembershipDirectoryTest extends TestCase
{
    private Uuid $organisationId;
    private Uuid $fixtureEvent;
    private Uuid $otherEvent;
    private User $listed;
    private User $other;
    private FixtureMembershipDirectory $directory;

    protected function setUp(): void
    {
        $this->organisationId = Uuid::v7();
        $this->fixtureEvent = Uuid::v7();
        $this->otherEvent = Uuid::v7();
        $this->listed = new User('Kemi', null, AccountOrigin::SelfRegistered);
        $this->other = new User('Tunde', null, AccountOrigin::SelfRegistered);
        $this->directory = new FixtureMembershipDirectory(
            new CanViewOnEveryEvent([$this->fixtureEvent, $this->otherEvent]),
            [$this->fixtureEvent->toRfc4122() => [$this->listed->getId()->toRfc4122() => [Permission::MessagesManage->value]]],
        );
    }

    #[Test]
    public function theListedAccountManagesMessagesOnTheFixtureEventAlone(): void
    {
        self::assertSame(
            [true, false, false],
            [
                $this->managesMessages($this->directory->grantsOnEvent($this->listed, $this->organisationId, $this->fixtureEvent)),
                $this->managesMessages($this->directory->grantsOnEvent($this->listed, $this->organisationId, $this->otherEvent)),
                $this->managesMessages($this->directory->grantsOnEvent($this->other, $this->organisationId, $this->fixtureEvent)),
            ],
        );
    }

    #[Test]
    public function theEventScopeCarriesTheSameAddition(): void
    {
        $listed = $this->directory->eventScopeIn($this->listed, $this->organisationId);
        $other = $this->directory->eventScopeIn($this->other, $this->organisationId);

        self::assertSame(
            [true, false, false],
            [
                $this->managesMessages($listed?->on($this->fixtureEvent)),
                $this->managesMessages($listed?->on($this->otherEvent)),
                $this->managesMessages($other?->on($this->fixtureEvent)),
            ],
        );
        self::assertEquals([$this->fixtureEvent], $listed?->eventsHolding(Permission::MessagesManage));
    }

    private function managesMessages(?Grants $grants): bool
    {
        return null !== $grants && $grants->holds(Permission::MessagesManage) && !$grants->holds(Permission::GuestsManage);
    }
}
