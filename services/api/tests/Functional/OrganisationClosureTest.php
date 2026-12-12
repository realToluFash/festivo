<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionReplay;
use App\Deletion\Pruner;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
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
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Mime\Email;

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
