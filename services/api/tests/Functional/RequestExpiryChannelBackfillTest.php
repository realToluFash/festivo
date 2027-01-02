<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Role;
use App\Enum\SeededRole;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

final class RequestExpiryChannelBackfillTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private string $membership;
    private string $owner;

    protected function setUp(): void
    {
        parent::setUp();

        $owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::em()->flush();
        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        $asker = self::service(UserRegistrar::class)->register('ada@okeke.ng', 'Ada Okeke', self::PASSWORD)->user;
        self::em()->flush();
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]));

        $this->owner = $owner->getId()->toRfc4122();
        $this->membership = Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT gen_random_uuid()::text'));
        self::em()->getConnection()->executeStatement(
            "INSERT INTO memberships (id, organisation_id, user_id, role_id, status, created_at, updated_at) VALUES (:id, :organisation, :user, :role, 'left_or_removed', '2026-10-22 10:00:00', '2026-10-22 10:00:00')",
            [
                'id' => $this->membership,
                'organisation' => $organisation->getId()->toRfc4122(),
                'user' => $asker->getId()->toRfc4122(),
                'role' => $role->getId()->toRfc4122(),
            ],
        );
    }

    #[Test]
    public function aRequestTheSweepClosedMovesToExpiry(): void
    {
        $this->asked('2026-10-22 10:00:00');
        $step = $this->ended('2026-11-21 10:00:00');
        $this->audited('membership.request_expired', '2026-11-21 10:01:00');

        $this->migrate();

        self::assertSame('expiry', $this->channel($step));
    }

    /** @return iterable<string, array{string}> */
    public static function auditedAt(): iterable
    {
        yield 'in the same second' => ['2026-10-23 10:00:00'];
        yield 'as the second turned' => ['2026-10-23 10:00:01'];
    }

    #[Test]
    #[DataProvider('auditedAt')]
    public function aRequestTurnedDownByARemovedDeciderStaysOnSettings(string $auditedAt): void
    {
        $this->asked('2026-10-22 10:00:00');
        $step = $this->ended('2026-10-23 10:00:00');
        $this->audited('membership.turned_down', $auditedAt);

        $this->migrate();

        self::assertSame('settings', $this->channel($step));
    }

    #[Test]
    public function aPersonTurnedDownThenLeftUnansweredKeepsOneOfEach(): void
    {
        $this->asked('2026-10-22 10:00:00');
        $turnedDown = $this->ended('2026-10-23 10:00:00');
        $this->audited('membership.turned_down', '2026-10-23 10:00:00');
        $this->asked('2026-10-31 10:00:00');
        $expired = $this->ended('2026-11-30 10:00:00');
        $this->audited('membership.request_expired', '2026-11-30 10:01:00');

        $this->migrate();

        self::assertSame(['settings', 'expiry'], [$this->channel($turnedDown), $this->channel($expired)]);
    }

    #[Test]
    public function aPersonLeftUnansweredThenTurnedDownKeepsOneOfEach(): void
    {
        $this->asked('2026-10-22 10:00:00');
        $expired = $this->ended('2026-11-21 10:00:00');
        $this->audited('membership.request_expired', '2026-11-21 10:01:00');
        $this->asked('2026-11-29 10:00:00');
        $turnedDown = $this->ended('2026-11-29 10:00:00');
        $this->audited('membership.turned_down', '2026-11-29 10:00:00');

        $this->migrate();

        self::assertSame(['expiry', 'settings'], [$this->channel($expired), $this->channel($turnedDown)]);
    }

    /** @return iterable<string, array{string, string, string, bool}> */
    public static function otherSteps(): iterable
    {
        yield 'a decider still here' => ['pending_approval', 'left_or_removed', 'settings', true];
        yield 'a request withdrawn' => ['pending_approval', 'left_or_removed', 'domain', false];
        yield 'a member removed' => ['active', 'left_or_removed', 'settings', false];
        yield 'a request approved' => ['pending_approval', 'active', 'settings', false];
    }

    #[Test]
    #[DataProvider('otherSteps')]
    public function noOtherStepMoves(string $from, string $to, string $channel, bool $decided): void
    {
        $step = $this->step($from, $to, $channel, '2026-10-23 10:00:00', $decided ? $this->owner : null);

        $this->migrate();

        self::assertSame($channel, $this->channel($step));
    }

    private function asked(string $at): void
    {
        $this->step('left_or_removed', 'pending_approval', 'request', $at);
    }

    private function ended(string $at): string
    {
        return $this->step('pending_approval', 'left_or_removed', 'settings', $at);
    }

    private function step(string $from, string $to, string $channel, string $at, ?string $actor = null): string
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->executeStatement(
            'INSERT INTO membership_transitions (id, membership_id, from_status, to_status, channel, actor_id, occurred_at) VALUES (:id, :membership, :from, :to, :channel, :actor, :at)',
            ['id' => $id, 'membership' => $this->membership, 'from' => $from, 'to' => $to, 'channel' => $channel, 'actor' => $actor, 'at' => $at],
        );

        return $id;
    }

    private function audited(string $action, string $at): void
    {
        self::em()->getConnection()->executeStatement(
            "INSERT INTO audit_entries (id, occurred_at, actor_type, subject_type, subject_id, action, changes) VALUES (gen_random_uuid(), :at, 'user', 'Membership', :membership, :action, '{}')",
            ['membership' => $this->membership, 'action' => $action, 'at' => $at],
        );
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version('DoctrineMigrations\Version20261227100000'))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::em()->getConnection()->executeStatement($query->getStatement());
        }
    }

    private function channel(string $step): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT channel FROM membership_transitions WHERE id = :id', ['id' => $step]));
    }
}
