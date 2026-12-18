<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\Auditor;
use App\Deletion\DeletionReplay;
use App\Deletion\Interfaces\PurgedFileRemoverInterface;
use App\Deletion\Pruner;
use App\Domain\Organisation\Export\OrganisationExports;
use App\Domain\Organisation\Export\PurgedExportRemover;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\OrganisationExport;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use App\Tests\Double\S3ClientFailingUnder;
use App\Tests\Traits\OnboardsAccounts;
use AsyncAws\Core\Configuration;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** Soirely closes an organisation from the server's console (sc-156089). */
final class OrganisationClosureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string CLOSED_AT = '2026-10-17 13:20:00';

    private const string REASON = 'Sent spam to guests, told 10 Oct';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::CLOSED_AT));
        $this->owner = $this->account('folake@ire.events', 'Folake Adeyemi', 'Africa/Lagos');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function aClosedOrganisationIsOutOfEveryMembersReachAtOnce(): void
    {
        $event = $this->event('Wedding', '+1 month', '+2 months');
        $bisi = $this->member('bisi@ire.events', 'Bisi Adeyemi');
        self::assertSame([200, 200], [$this->reach($this->owner), $this->reach($this->owner, $event)]);

        self::assertSame(0, $this->close()->getStatusCode());

        self::assertSame([404, 404, 404], [$this->reach($this->owner), $this->reach($bisi), $this->reach($this->owner, $event)]);
    }

    #[Test]
    public function theTrailRecordsSupportTheAgentAndTheReason(): void
    {
        $this->close(['--agent' => ' Adaeze from support ']);

        $entry = $this->entry('organisation.deleted');
        self::assertSame([Actor::Agent, null, 'Adaeze from support'], [$entry->getActorType(), $entry->getActorId(), $entry->getActorLabel()]);
        self::assertEquals(['deletedAt' => [null, '2026-10-17T13:20:00+00:00'], 'reason' => [null, self::REASON]], $entry->getChanges());
    }

    #[Test]
    public function everyActiveMemberIsEmailedInTheirOwnLanguageWithoutTheReason(): void
    {
        $this->member('bisi@ire.events', 'Bisi Adeyemi', 'fr');
        $this->member('kemi@ire.events', 'Kemi Ola', status: MembershipStatus::PendingApproval);

        $this->close();

        $mailer = self::service(UserMailer::class);
        $named = ['{organisation}' => 'Ìrè Events'];
        $subjects = Vec\map(['en', 'fr'], static fn (string $locale): string => $mailer->line('organisationDeleted.subject', $locale, $named));
        $mails = Dict\pull(
            Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && Iter\contains($subjects, $message->getSubject())),
            static fn (object $mail): Email => Type\instance_of(Email::class)->coerce($mail),
            static fn (object $mail): string => Type\instance_of(Email::class)->coerce($mail)->getTo()[0]->getAddress(),
        );
        self::assertSame(['bisi@ire.events', 'folake@ire.events'], Vec\sort(Vec\keys($mails)));

        foreach (['folake@ire.events' => [$this->owner, 'en'], 'bisi@ire.events' => [null, 'fr']] as $address => [$reader, $locale]) {
            $reader ??= self::em()->getRepository(User::class)->findOneBy(['name' => 'Bisi Adeyemi']) ?? self::fail('no Bisi');
            $body = (string) $mails[$address]->getTextBody();
            self::assertSame($mailer->line('organisationDeleted.subject', $locale, $named), $mails[$address]->getSubject());
            self::assertSame([
                $mailer->line('organisationDeleted.closed', $locale, [...$named, '{when}' => $mailer->moment(new DateTimeImmutable(self::CLOSED_AT), $reader, $locale)]),
                $mailer->line('organisationDeleted.restore', $locale, ['{deadline}' => $mailer->deadline(new DateTimeImmutable('2026-11-16 13:20:00'), $reader, $locale)]),
            ], Vec\slice(Str\split($body, "\n\n"), 0, 2));
            self::assertStringContainsString($mailer->line('organisationDeleted.footer', $locale, $named), $body);
            self::assertStringNotContainsString(self::REASON, $body);
        }
    }

    #[Test]
    public function supportRestoresItUntilTheWindowClosesAndNotAfter(): void
    {
        $this->close();

        self::mockTime(new DateTimeImmutable('2026-11-16 13:19:59'));
        self::assertSame(0, $this->restore());
        self::assertSame(200, $this->reach($this->owner));

        $this->close();
        self::mockTime(new DateTimeImmutable('2026-12-16 13:19:59'));
        self::assertSame(1, $this->restore());
    }

    #[Test]
    public function thePurgeTakesItWithItsEventsOnceTheWindowHasClosed(): void
    {
        $event = $this->event('Wedding', '+1 month', '+2 months');
        $this->close();

        self::mockTime(new DateTimeImmutable('2026-11-16 13:19:59'));
        self::assertSame(0, self::service(Pruner::class)->prune());

        self::mockTime(new DateTimeImmutable('2026-11-16 13:20:00'));
        self::assertSame(1, self::service(Pruner::class)->prune());
        self::assertSame([0, 0], [$this->rows('organisations', $this->organisation->getId()->toRfc4122()), $this->rows('events', $event->getId()->toRfc4122())]);
    }

    #[Test]
    public function thePurgeTakesItsExportFilesAndNoOtherOrganisations(): void
    {
        $export = new OrganisationExport($this->organisation, $this->owner, new DateTimeImmutable(self::CLOSED_AT));
        self::em()->persist($export);
        self::em()->flush();
        self::service(OrganisationExports::class)->prepare($export);
        self::em()->refresh($export);
        $prepared = $export->getFileKey() ?? self::fail('no file');
        $noRowNames = $this->exportFilesOf($this->organisation->getId()->toRfc4122());
        $theirs = $this->exportFilesOf(Uuid::v7()->toRfc4122());
        $this->close();

        self::mockTime(new DateTimeImmutable('2026-11-16 13:19:59'));
        self::service(Pruner::class)->prune();
        self::assertSame([$prepared, ...$noRowNames, ...$theirs], $this->kept([$prepared, ...$noRowNames, ...$theirs]));

        self::mockTime(new DateTimeImmutable('2026-11-16 13:20:00'));
        self::assertSame(1, self::service(Pruner::class)->prune());
        self::assertSame($theirs, $this->kept([$prepared, ...$noRowNames, ...$theirs]));
    }

    #[Test]
    public function exportFilesTheStoreWillNotGiveUpAreLoggedAndTheRestStillGo(): void
    {
        $id = $this->organisation->getId()->toRfc4122();
        [$organisationExport, $auditExport, $guestDataExport] = $this->exportFilesOf($id);
        $this->close();
        $env = static fn (string $name): string => Type\string()->coerce($_SERVER[$name]);
        $store = new ObjectStore(new S3ClientFailingUnder(Configuration::create([
            'endpoint' => $env('STORAGE_ENDPOINT'),
            'region' => $env('STORAGE_REGION'),
            'accessKeyId' => $env('STORAGE_KEY'),
            'accessKeySecret' => $env('STORAGE_SECRET'),
            'pathStyleEndpoint' => 'true',
        ]), 'organisation-exports/' . $id), $env('STORAGE_BUCKET_PRIVATE'), $env('STORAGE_BUCKET_PUBLIC'), $env('STORAGE_PUBLIC_ENDPOINT'));
        $logger = new RecordingLogger();
        $remover = new PurgedExportRemover(self::service(Connection::class), $store, $logger);

        $remover->remove($remover->purgedBy(new DateTimeImmutable(self::CLOSED_AT)));

        self::assertSame([$organisationExport], $this->kept([$organisationExport, $auditExport, $guestDataExport]));
        self::assertSame(['error'], Vec\map($logger->records, static fn (array $record): mixed => $record['level']));
        self::assertSame('organisation-exports/' . $id . '/', $logger->contexts[0]['folder'] ?? null);
    }

    #[Test]
    public function aCoverTheStoreWillNotDeleteIsLoggedAndTheExportFilesStillGo(): void
    {
        $files = $this->exportFilesOf($this->organisation->getId()->toRfc4122());
        $this->close();
        self::mockTime(new DateTimeImmutable('2026-11-16 13:20:00'));
        $covers = new class implements PurgedFileRemoverInterface {
            public function purgedBy(DateTimeImmutable $cutoff): array
            {
                return ['event-covers/a-cover'];
            }

            public function remove(array $keys): void
            {
                throw new RuntimeException('The store did not answer.');
            }
        };
        $logger = new RecordingLogger();
        $pruner = new Pruner(self::service(Connection::class), self::em(), self::service(Auditor::class), self::service(ClockInterface::class), $logger, [$covers, self::service(PurgedExportRemover::class)], [], []);

        self::assertSame(1, $pruner->prune());

        self::assertSame([], $this->kept($files));
        self::assertSame([$covers::class, ['event-covers/a-cover']], [$logger->contexts[0]['remover'] ?? null, $logger->contexts[0]['keys'] ?? null]);
    }

    #[Test]
    public function aRestoredBackupClosesItAgainAtItsOriginalTimeAsSupport(): void
    {
        $this->close();
        $id = $this->organisation->getId()->toRfc4122();
        $db = self::service(Connection::class);
        $db->executeStatement('UPDATE organisations SET deleted_at = NULL, deleted_by = NULL WHERE id = :id', ['id' => $id]);
        $db->executeStatement("DELETE FROM audit_entries WHERE action = 'organisation.deleted'");
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2026-10-20 09:00:00'));

        self::service(DeletionReplay::class)->run();

        self::assertSame(self::CLOSED_AT, $db->fetchOne('SELECT deleted_at FROM organisations WHERE id = :id', ['id' => $id]));
        $entry = $this->entry('organisation.deleted');
        self::assertSame([Actor::Agent, self::CLOSED_AT], [$entry->getActorType(), $entry->getOccurredAt()->format('Y-m-d H:i:s')]);
    }

    /** @return iterable<string, array{array<string, string>, string}> */
    public static function refusals(): iterable
    {
        yield 'not an id' => [['organisation' => 'ire-events'], 'That is not an organisation id.'];
        yield 'no such organisation' => [['organisation' => '0199f0c2-7a51-7c33-8d0e-3b5a9c1d2e4f'], 'No organisation has that id.'];
        yield 'no agent' => [['--agent' => ''], 'Name the agent and the reason.'];
        yield 'a blank agent' => [['--agent' => '  '], 'Name the agent and the reason.'];
        yield 'no reason' => [['--reason' => ''], 'Name the agent and the reason.'];
        yield 'a blank reason' => [['--reason' => '  '], 'Name the agent and the reason.'];
    }

    /** @param array<string, string> $input */
    #[Test]
    #[DataProvider('refusals')]
    public function aRefusalSaysWhyInOneLineAndChangesNothing(array $input, string $line): void
    {
        $this->assertRefused($line, $this->close($input));

        self::assertSame(200, $this->reach($this->owner));
    }

    #[Test]
    public function oneAlreadyClosedIsRefusedWithWhenItWas(): void
    {
        $this->close();
        self::mockTime(new DateTimeImmutable('2026-10-18 09:00:00'));

        $this->assertRefused('It was already deleted on 2026-10-17 13:20:00 UTC.', $this->close());

        self::assertSame(1, self::em()->getRepository(AuditEntry::class)->count(['action' => 'organisation.deleted']));
    }

    #[Test]
    public function anEventHappeningNowRefusesItUnlessTheRiskCannotWait(): void
    {
        $this->live($this->event('Brunch', '-2 hours', '+1 hour'));
        $this->live($this->event(Str\repeat('Wedding <b>', 20), '-1 hour', '+3 hours'));

        $this->assertRefused(Str\format('%s is happening now, until 2026-10-17 16:20:00 UTC. Add --during-event only for a risk that cannot wait.', Str\repeat('Wedding <b>', 20)), $this->close());
        self::assertSame(200, $this->reach($this->owner));

        self::assertSame(0, $this->close(['--during-event' => true])->getStatusCode());
        self::assertSame(404, $this->reach($this->owner));
        self::assertSame([null, true], $this->entry('organisation.deleted')->getChanges()['duringEvent'] ?? null);
    }

    #[Test]
    public function anEventThatIsNotHappeningNowDoesNotRefuseIt(): void
    {
        $this->live($this->event('Paused', '-1 hour', '+3 hours'))->pause(new DateTimeImmutable(self::CLOSED_AT));
        $this->live($this->event('Just over', '-3 hours', '+0 hours'));
        $this->live($this->event('To come', '+1 second', '+3 hours'));
        $this->event('A draft', '-1 hour', '+3 hours');
        self::em()->flush();

        self::assertSame(0, $this->close()->getStatusCode());
    }

    private function assertRefused(string $line, CommandTester $command): void
    {
        self::assertNotSame(0, $command->getStatusCode());
        self::assertSame($line . "\n", $command->getDisplay(true));
    }

    /** @param array<string, string|true> $input */
    private function close(array $input = []): CommandTester
    {
        self::em()->clear();
        $command = $this->command('app:close-organisation');
        $command->execute([
            'organisation' => $this->organisation->getId()->toRfc4122(),
            '--agent' => 'Adaeze from support',
            '--reason' => self::REASON,
            ...$input,
        ]);

        return $command;
    }

    private function restore(): int
    {
        self::em()->clear();

        return $this->command('app:restore-organisation')->execute(['organisation' => $this->organisation->getId()->toRfc4122(), '--agent' => 'Adaeze from support']);
    }

    private function command(string $name): CommandTester
    {
        return new CommandTester(new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find($name));
    }

    private function entry(string $action): AuditEntry
    {
        return self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectId' => $this->organisation->getId()]) ?? self::fail('no entry');
    }

    private function rows(string $table, string $id): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(Str\format('SELECT COUNT(*) FROM %s WHERE id = :id', $table), ['id' => $id]));
    }

    /** @return array{string, string, string} a file of each kind of export, as a try that died before its row named it leaves one */
    private function exportFilesOf(string $organisation): array
    {
        $try = $organisation . '/' . Uuid::v7()->toRfc4122() . '-1';
        $keys = ['organisation-exports/' . $try . '.zip', 'audit-exports/' . $try . '.csv', 'guest-data-exports/' . $try . '.zip'];

        foreach ($keys as $key) {
            self::service(ObjectStore::class)->keep($key, 'Amaka Obi, peanuts', 'application/octet-stream');
        }

        return $keys;
    }

    /**
     * @param list<string> $keys
     *
     * @return list<string> those still in the private bucket
     */
    private function kept(array $keys): array
    {
        $store = self::service(ObjectStore::class);

        return Vec\filter($keys, static fn (string $key): bool => [$key] === $store->keptUnder($key));
    }

    private function event(string $name, string $starts, string $ends): Event
    {
        $now = new DateTimeImmutable(self::CLOSED_AT);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $event = new Event($organisation, $name, EventType::Wedding, $now->modify($starts), $now->modify($ends), 'NGN');
        self::em()->persist($event);
        self::em()->flush();

        return $event;
    }

    private function live(Event $event): Event
    {
        $event->makeLive(new DateTimeImmutable('2026-10-01 09:00:00'));
        self::em()->flush();

        return $event;
    }

    private function account(string $address, string $name, string $zone): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        $user->setTimezone($zone);
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, ?string $locale = null, MembershipStatus $status = MembershipStatus::Active): User
    {
        $user = $this->account($address, $name, 'Europe/London');
        $user->setLocale($locale);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, $status, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    /** The status the organisation, or one of its events, answers them with. */
    private function reach(User $user, ?Event $event = null): int
    {
        $path = null === $event ? '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/permissions' : '/api/events/' . $event->getId()->toRfc4122();
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request('GET', $path, server: ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who)]);

        return $this->client->getResponse()->getStatusCode();
    }
}
