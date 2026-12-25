<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionRecords;
use App\Deletion\DeletionReplay;
use App\Deletion\Pruner;
use App\Deletion\Restorer;
use App\Domain\Organisation\Http\MemberSerialiser;
use App\Domain\Organisation\Invitations\InvitationSender;
use App\Entity\Invitation;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\DeletedKind;
use App\Enum\ErrorCode;
use App\Enum\InvitationStatus;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Repository\InvitationRepository;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Traits\InvitesPeople;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class UnacceptedInvitationErasureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;

    private const string RECIPIENT = 'never.registered@example.com';

    private const string ENDED = '2027-03-01 03:56:01';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = self::inviter('folake@ire.events');
        $this->organisation = self::organisationFor($this->owner);
    }

    /** @return iterable<string, array{InvitationStatus, string, ?string}> */
    public static function endings(): iterable
    {
        yield 'unanswered, still saying pending' => [InvitationStatus::Pending, self::ENDED, null];
        yield 'unanswered, written down as expired' => [InvitationStatus::Expired, self::ENDED, null];
        yield 'declined before it would have expired' => [InvitationStatus::Declined, '2027-03-07 12:00:00', 'declined_at'];
        yield 'withdrawn before it would have expired' => [InvitationStatus::Revoked, '2027-03-07 12:00:00', 'revoked_at'];
        yield 'withdrawn long after it expired' => [InvitationStatus::Revoked, '2027-01-01 12:00:00', 'revoked_at'];
    }

    #[Test]
    #[DataProvider('endings')]
    public function theNightlyRunErasesItInsideThirtyDaysEvenWhenOneNightFails(InvitationStatus $status, string $expiresAt, ?string $endedColumn): void
    {
        $id = $this->ended($status, $expiresAt, $endedColumn);

        $this->runAt('2027-03-29 03:56:00');
        self::assertTrue($this->exists($id), 'a second short of 28 days');

        $this->runAt('2027-03-30 03:56:00');
        self::assertFalse($this->exists($id), 'the last run but one before the 30 days are up');
        self::assertSame(0, $this->addressed(self::RECIPIENT));
    }

    #[Test]
    public function aLiveInvitationSurvivesAndCountsFromTheSevenDayBoundary(): void
    {
        [$invitation, $token] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $expiresAt = $invitation->getExpiresAt();
        self::assertSame(InvitationStatus::Pending, $invitation->getStatusAt($expiresAt->modify('-1 second')));
        self::assertSame(InvitationStatus::Expired, $invitation->getStatusAt($expiresAt));

        $this->runAt($expiresAt->modify('-1 second')->format('Y-m-d H:i:s'));
        self::assertSame(200, $this->call('POST', '/api/invitations/link', ['token' => $token]));

        $this->runAt($expiresAt->modify('+28 days -1 second')->format('Y-m-d H:i:s'));
        self::assertTrue($this->exists(self::idOf($invitation)));
        $this->runAt($expiresAt->modify('+28 days')->format('Y-m-d H:i:s'));
        self::assertFalse($this->exists(self::idOf($invitation)));
    }

    #[Test]
    public function anAcceptedInvitationIsKeptEvenOnceItsOrganisationIsGone(): void
    {
        $id = $this->ended(InvitationStatus::Accepted, '2027-01-01 12:00:00', 'accepted_at');
        $this->runAt('2028-03-01 03:56:00');
        self::assertTrue($this->exists($id));

        $this->db()->executeStatement('UPDATE invitations SET organisation_id = NULL WHERE id = :id', ['id' => $id]);
        $this->runAt('2028-03-02 03:56:00');
        self::assertTrue($this->exists($id));
    }

    #[Test]
    public function thePurgeOfItsOrganisationErasesItBeforeItsOwnDeadline(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        [$elsewhere] = self::invitationTo('someone.else@example.com');
        $this->db()->executeStatement('UPDATE invitations SET expires_at = :at', ['at' => '2027-03-08 12:00:00']);
        $this->deleteOrganisationAt('2027-03-01 12:00:00');

        self::mockTime(new DateTimeImmutable('2027-03-31 11:59:59'));
        self::service(Pruner::class)->prune();
        self::assertTrue($this->exists(self::idOf($invitation)), 'its organisation can still be restored');

        self::mockTime(new DateTimeImmutable('2027-03-31 12:00:00'));
        self::service(Pruner::class)->prune();
        self::assertFalse($this->exists(self::idOf($invitation)));
        self::assertTrue($this->exists(self::idOf($elsewhere)));
    }

    #[Test]
    public function restoringItsOrganisationNeitherErasesItNorRenewsItsLink(): void
    {
        [$invitation, $token] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $held = fn (): array => $this->db()->fetchAssociative('SELECT * FROM invitations WHERE id = :id', ['id' => self::idOf($invitation)]) ?: self::fail('erased');
        $before = $held();
        $this->deleteOrganisationAt(new DateTimeImmutable()->format('Y-m-d H:i:s'));

        self::service(Restorer::class)->restore(DeletedKind::Organisation, $this->organisation->getId(), 'Support');

        self::assertSame($before, $held());
        self::assertSame(200, $this->call('POST', '/api/invitations/link', ['token' => $token]));
    }

    #[Test]
    public function theFirstRunErasesTheBacklogAndARetryTouchesNoFreshInvitation(): void
    {
        $this->ended(InvitationStatus::Pending, '2026-01-01 12:00:00', null);
        [$orphan] = self::invitationTo('left.behind@example.com');
        $this->db()->executeStatement('UPDATE invitations SET organisation_id = NULL WHERE id = :id', ['id' => self::idOf($orphan)]);

        $now = new DateTimeImmutable()->format('Y-m-d H:i:s');
        self::assertStringContainsString('Erased 2 unaccepted invitations.', $this->runAt($now));
        self::assertSame([0, 0], [$this->addressed(self::RECIPIENT), $this->addressed('left.behind@example.com')]);

        [$fresh, $token] = self::invitationTo(self::RECIPIENT, $this->organisation);
        self::assertStringContainsString('Erased 0 unaccepted invitations.', $this->runAt($now));
        self::assertTrue($this->exists(self::idOf($fresh)));
        self::assertSame(200, $this->call('POST', '/api/invitations/link', ['token' => $token]));
    }

    #[Test]
    public function oneSentAgainAfterItLapsedIsLiveAgainAndSurvivesTheRun(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $id = self::idOf($invitation);
        $this->db()->update('invitations', ['expires_at' => '2026-01-01 12:00:00'], ['id' => $id]);
        self::em()->clear();

        $path = '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/members/invite';
        self::assertSame(201, $this->call('POST', $path, ['email' => self::RECIPIENT, 'roleId' => $invitation->getRole()?->getId()->toRfc4122()], $this->owner));

        $this->runAt(new DateTimeImmutable()->format('Y-m-d H:i:s'));
        self::assertTrue($this->exists($id));
        self::assertSame(1, $this->addressed(self::RECIPIENT));
    }

    #[Test]
    public function aLapsedOneSentByTwoAdminsAtOnceKeepsTheRoleOfTheLastToSendIt(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $member = $invitation->getRole() ?? self::fail('no role');
        $admin = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Admin]) ?? self::fail('no Admin role');
        self::assertNotSame($admin, $member);
        $invitation->setExpiresAt(new DateTimeImmutable('2026-01-01 12:00:00'));
        self::em()->flush();
        $this->db()->update('invitations', [
            'role_id' => $admin->getId()->toRfc4122(),
            'expires_at' => new DateTimeImmutable('+7 days')->format('Y-m-d H:i:s'),
        ], ['id' => self::idOf($invitation)]);
        self::service(InvitationRepository::class)->findPending($this->organisation, self::RECIPIENT);
        self::assertSame($member, $invitation->getRole(), 'a read without the lock leaves the loaded invitation as it was');

        self::service(InvitationSender::class)->invite($this->organisation, self::RECIPIENT, $member, $this->owner);

        self::assertSame($member->getId()->toRfc4122(), $this->db()->fetchOne('SELECT role_id FROM invitations WHERE id = :id', ['id' => self::idOf($invitation)]));
    }

    #[Test]
    public function theJobRunsEveryDay(): void
    {
        self::assertContains(
            '56 3 * * * php /app/bin/console app:erase-unaccepted-invitations --no-interaction',
            Str\split(File\read(__DIR__ . '/../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function anErasedInvitationIsAnsweredAsOneThatNeverWas(): void
    {
        [$invitation, $token] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $id = self::idOf($invitation);
        $this->runAt($invitation->getExpiresAt()->modify('+28 days')->format('Y-m-d H:i:s'));
        self::em()->clear();
        self::mockTime(new DateTimeImmutable());
        $recipient = self::inviter(self::RECIPIENT, 'Kemi Lawal');

        foreach ([['/api/invitations/link', ['token' => $token]], ['/api/invitations/' . $id . '/accept', []], ['/api/invitations/' . $id . '/decline', []]] as [$path, $body]) {
            self::assertSame(404, $this->call('POST', $path, $body, $recipient));
            $answer = (string) $this->client->getResponse()->getContent();
            self::assertStringContainsString(ErrorCode::InvitationNotFound->value, $answer);
            self::assertStringNotContainsString(self::RECIPIENT, $answer);
            self::assertStringNotContainsString(Json\encode($this->organisation->getName()), $answer);
        }
    }

    /** @return iterable<string, array{string}> */
    public static function backups(): iterable
    {
        yield 'taken just before the erasure' => ['declined'];
        yield 'taken before the decline' => ['pending'];
    }

    #[Test]
    #[DataProvider('backups')]
    public function aRestoreErasesItAgainWhateverStateTheBackupHoldsItIn(string $heldAs): void
    {
        $id = $this->ended(InvitationStatus::Declined, '2027-03-07 12:00:00', 'declined_at');
        $backup = $this->db()->fetchOne('SELECT to_jsonb(i) FROM invitations i WHERE id = :id', ['id' => $id]);
        $this->runAt('2027-03-30 03:56:00');
        $this->db()->executeStatement('INSERT INTO invitations SELECT * FROM jsonb_populate_record(NULL::invitations, CAST(:held AS jsonb))', ['held' => $backup]);
        if ('pending' === $heldAs) {
            $this->db()->executeStatement("UPDATE invitations SET status = 'pending', declined_at = NULL WHERE id = :id", ['id' => $id]);
        }
        [$untouched] = self::invitationTo('still.live@example.com', $this->organisation);

        self::em()->clear();
        self::service(DeletionReplay::class)->run();

        self::assertFalse($this->exists($id));
        self::assertTrue($this->exists(self::idOf($untouched)));
        self::assertSame([[
            'kind' => 'invitation',
            'ids' => [$id],
            'at' => '2027-03-30T03:56:00Z',
            'putBack' => false,
            'by' => null,
            'removal' => null,
        ]], $this->entriesFor($id));
    }

    #[Test]
    public function erasingOneLeavesNoNewTraceOfItsAddress(): void
    {
        $this->ended(InvitationStatus::Pending, self::ENDED, null);
        $entries = fn (): int => Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM audit_entries'));
        $before = $entries();

        $this->runAt('2027-03-30 03:56:00');

        self::assertSame($before, $entries());
    }

    /** @return iterable<string, array{InvitationStatus, ?string}> */
    public static function erasures(): iterable
    {
        yield 'expired' => [InvitationStatus::Pending, null];
        yield 'declined' => [InvitationStatus::Declined, 'declined_at'];
        yield 'withdrawn' => [InvitationStatus::Revoked, 'revoked_at'];
    }

    #[Test]
    #[DataProvider('erasures')]
    public function everyStoredEmailOfItGoesWithItAndNoOtherInvitationsDoes(InvitationStatus $status, ?string $endedColumn): void
    {
        $id = $this->ended($status, self::ENDED, $endedColumn);
        $this->email($id, 'sent', '2027-02-22 03:56:01');
        $this->email($id, 'failed', '2027-03-29 12:00:00');
        $this->email($id, 'pending', null);
        [$other] = self::invitationTo(self::RECIPIENT);
        $this->db()->update('invitations', ['expires_at' => '2027-04-05 12:00:00'], ['id' => self::idOf($other)]);
        $this->email(self::idOf($other), 'sent', '2027-03-29 12:00:00');

        $this->runAt('2027-03-29 03:56:00');
        self::assertSame([3, 3], $this->emailsOf($id));

        $this->runAt('2027-03-30 03:56:00');
        self::assertSame([0, 0], $this->emailsOf($id), 'the resend and the queued retry too');
        self::assertSame([1, 1], $this->emailsOf(self::idOf($other)), 'to the same address, on its own clock');
    }

    #[Test]
    public function thePurgeOfItsOrganisationTakesItsStoredEmailsEvenOneThatNamesNoOrganisation(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $this->email(self::idOf($invitation), 'sent', '2027-03-01 12:00:00');
        $this->deleteOrganisationAt('2027-03-01 12:00:00');

        self::mockTime(new DateTimeImmutable('2027-03-31 12:00:00'));
        self::service(Pruner::class)->prune();

        self::assertSame([0, 0], $this->emailsOf(self::idOf($invitation)));
    }

    #[Test]
    public function theFirstRunTakesTheEmailsOfAnInvitationErasedBeforeIt(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $id = self::idOf($invitation);
        $this->email($id, 'sent', '2027-03-01 12:00:00');
        $this->db()->delete('invitations', ['id' => $id]);

        $this->runAt('2027-03-02 03:56:00');

        self::assertSame([0, 0], $this->emailsOf($id));
    }

    #[Test]
    public function aRestoreErasesItsStoredEmailsAgainBeforeTheyCanBeSent(): void
    {
        $id = $this->ended(InvitationStatus::Declined, '2027-03-07 12:00:00', 'declined_at');
        $backup = $this->db()->fetchOne('SELECT to_jsonb(i) FROM invitations i WHERE id = :id', ['id' => $id]);
        $this->runAt('2027-03-30 03:56:00');
        $this->db()->executeStatement('INSERT INTO invitations SELECT * FROM jsonb_populate_record(NULL::invitations, CAST(:held AS jsonb))', ['held' => $backup]);
        $this->email($id, 'pending', null);

        self::em()->clear();
        self::service(DeletionReplay::class)->run();

        self::assertSame([0, 0], $this->emailsOf($id));
    }

    #[Test]
    public function theDateItWasLastSentOutlivesItsDeliveryRecord(): void
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $this->db()->update('invitations', ['created_at' => '2027-01-01 12:00:00', 'expires_at' => '2027-03-08 12:00:00'], ['id' => self::idOf($invitation)]);
        self::em()->clear();
        $kept = self::em()->find(Invitation::class, $invitation->getId()) ?? self::fail('erased');

        self::assertSame('2027-03-01T12:00:00+00:00', MemberSerialiser::invitation($kept, new DateTimeImmutable('2027-03-31 12:00:00'))['sentAt']);

        $kept->setStatus(InvitationStatus::Accepted);
        $kept->setAcceptedAt(new DateTimeImmutable('2027-03-02 12:00:00'));
        $kept->setAcceptedBy($this->owner);
        $joined = new Membership($this->organisation, $this->owner, $kept->getRole() ?? self::fail('no role'), MembershipStatus::Active, new DateTimeImmutable('2027-03-02 12:00:00'));

        self::assertSame('2027-03-01T12:00:00+00:00', MemberSerialiser::member($joined, [], [$kept], $this->owner, static fn (): string => '')['invitedAt'], 'as a member who joined by it reads');
    }

    private function ended(InvitationStatus $status, string $expiresAt, ?string $endedColumn): string
    {
        [$invitation] = self::invitationTo(self::RECIPIENT, $this->organisation);
        $this->db()->update('invitations', [
            'status' => $status->value,
            'expires_at' => $expiresAt,
            ...(null === $endedColumn ? [] : [$endedColumn => self::ENDED]),
        ], ['id' => self::idOf($invitation)]);

        return self::idOf($invitation);
    }

    private function deleteOrganisationAt(string $at): void
    {
        $this->db()->executeStatement(
            'UPDATE organisations SET deleted_at = :at WHERE id = :id',
            ['at' => new DateTimeImmutable($at), 'id' => $this->organisation->getId()->toRfc4122()],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
        self::em()->clear();
    }

    private function runAt(string $at): string
    {
        self::mockTime(new DateTimeImmutable($at));
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-unaccepted-invitations'));
        self::assertSame(Command::SUCCESS, $tester->execute([]));

        return $tester->getDisplay();
    }

    private function email(string $invitation, string $status, ?string $finishedAt): void
    {
        $this->db()->executeStatement(
            <<<'SQL'
                WITH copy AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at, finished_at)
                    VALUES (gen_random_uuid(), 'mail.invitation', gen_random_uuid()::text, :invitation || ':' || gen_random_uuid(), '{}', '2027-02-22 03:56:00', '{}', '{}', 0, 'fanned_out', '2027-02-22 03:56:00', '2027-02-22 03:56:00')
                    RETURNING id, type, source_id, due_at, created_at
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, finished_at)
                SELECT gen_random_uuid(), id, type, source_id, 'person', gen_random_uuid(), 'email', 0, :status, due_at, due_at, 0, created_at, CAST(:finished AS timestamp)
                FROM copy
                SQL,
            ['invitation' => $invitation, 'status' => $status, 'finished' => $finishedAt],
        );
    }

    /** @return array{int, int} the queued rows and the delivery records */
    private function emailsOf(string $invitation): array
    {
        $count = fn (string $table): int => Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM ' . $table . " WHERE split_part(source_id, ':', 1) = :id", ['id' => $invitation]));

        return [$count('scheduled_notifications'), $count('notification_deliveries')];
    }

    private function exists(string $id): bool
    {
        return false !== $this->db()->fetchOne('SELECT 1 FROM invitations WHERE id = :id', ['id' => $id]);
    }

    private function addressed(string $email): int
    {
        return Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM invitations WHERE email = :email', ['email' => $email]));
    }

    /** @return list<mixed> */
    private function entriesFor(string $id): array
    {
        $store = self::service(ObjectStore::class);

        return Vec\filter(
            Vec\map($store->keptUnder(DeletionRecords::PREFIX), static fn (string $key): mixed => Json\decode($store->readKept($key))),
            static fn (mixed $entry): bool => \is_array($entry) && [$id] === $entry['ids'],
        );
    }

    /** @param array<string, mixed> $body */
    private function call(string $method, string $path, array $body, ?User $as = null): int
    {
        $headers = ['CONTENT_TYPE' => 'application/json'];
        if (null !== $as) {
            $headers['HTTP_AUTHORIZATION'] = 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($as);
        }
        $this->client->request($method, $path, server: $headers, content: Json\encode((object) $body));

        return $this->client->getResponse()->getStatusCode();
    }

    private static function idOf(Invitation $invitation): string
    {
        return $invitation->getId()->toRfc4122();
    }

    private function db(): Connection
    {
        return self::service(Connection::class);
    }
}
