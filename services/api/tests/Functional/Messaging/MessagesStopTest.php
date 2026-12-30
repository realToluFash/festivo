<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\AuditEntry;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\Actor;
use App\Enum\MailEventKind;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReportsMail;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Mime\Email;

/** Soirely support stops one organisation's messages from the server's console, and lets them go again (sc-156159). */
final class MessagesStopTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use ReportsMail;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOW = '2026-11-21T13:20:00+00:00';

    private const string LATER = '2026-11-25T09:00:00+00:00';

    private const string REASON = 'WhatsApp messages its guests never agreed to';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function aStopSaysSoInOneLineAndTheTrailRecordsSupportTheAgentAndTheReason(): void
    {
        $stop = $this->stop(['--agent' => ' Adaeze from support ']);

        self::assertSame(0, $stop->getStatusCode());
        self::assertSame("Messages from Ìrè Events are stopped. Tell its owners why, in writing, today (Terms 7.4).\n", $stop->getDisplay(true));
        $entry = $this->entry('organisation.messages_stopped');
        self::assertSame([Actor::Agent, null, 'Adaeze from support'], [$entry->getActorType(), $entry->getActorId(), $entry->getActorLabel()]);
        self::assertEquals(['messagesStoppedAt' => [null, '2026-11-21T13:20:00+00:00'], 'reason' => [null, self::REASON]], $entry->getChanges());
        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', '/api/orgs')['organisations'] ?? null);
        self::assertSame('2026-11-21T13:20:00+00:00', $listed[0]['messagesStoppedAt'] ?? null);
    }

    #[Test]
    public function aSendWhileStoppedIsRefusedAndNothingIsQueued(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->stop();

        $refused = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.']);

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/messages_stopped', $refused['type'] ?? null);
        self::assertSame('Not sent. Soirely stopped messages from Ìrè Events, so nothing was queued and no credits were used.', $refused['detail'] ?? null);
        self::assertSame('2026-11-21T13:20:00+00:00', $refused['stoppedAt'] ?? null);
        self::assertSame(0, $this->rowsOf('SELECT COUNT(*) FROM guest_messages'));
    }

    #[Test]
    public function aMessageWaitingForItsTimeIsCancelledAndNeverGoesOnceMessagesGoAgain(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        $this->stop();
        self::assertSame(0, $this->resume()->getStatusCode());
        self::mockTime(new DateTimeImmutable(self::LATER));
        $this->work();

        $shown = $this->shown(Type\string()->coerce($sent['id']));
        self::assertSame(['cancelled', 'messages_stopped', '2026-11-21T13:20:00+00:00'], [$shown['state'] ?? null, $shown['reason'] ?? null, $shown['endedAt'] ?? null]);
        self::assertSame([], $this->toGuests());
    }

    #[Test]
    public function aTextWaitingForCreditsIsCancelledItsSendIsNotRetriedAndANewSendGoesOnceLetGo(): void
    {
        $guest = $this->add('Emeka Nwosu', null);
        $this->changeMobile($guest, '+2348031234567');
        $this->setCredits(0);
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::assertSame(['credits'], $this->column('held', Type\string()->coerce($sent['id'])));

        $this->stop();
        $this->work();
        $this->setCredits(100000);
        $this->resume();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:25:00+00:00'));
        $this->work();

        self::assertSame([['not_sent', 'messages_stopped']], Vec\map($this->deliveries(Type\string()->coerce($sent['id'])), static fn (array $row): array => [$row['state'], $row['reason']]));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(100000, $this->creditsFree());

        $again = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($again));
        $this->work();
        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
    }

    /** @return iterable<string, array{string, bool}> */
    public static function recoverySends(): iterable
    {
        yield 'Resend to the {n} not reached' => ['resend', false];
        yield 'Send to {name} again' => ['resend', true];
        yield 'Send by SMS' => ['try-sms', true];
    }

    #[Test]
    #[DataProvider('recoverySends')]
    public function aRecoverySendWhileStoppedIsRefusedQueuesNothingAndHoldsNoCredits(string $send, bool $toOne): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.'])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryIds($id)[0], 'emeka@example.test');
        $this->stop();
        $before = $this->creditsFree();

        $refused = 'try-sms' === $send
            ? $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka, ['rates' => null])
            : $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['sms'], ...$toOne ? ['guestId' => $emeka] : []]);

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/messages_stopped', $refused['type'] ?? null);
        self::assertCount(1, $this->deliveryIds($id));
        self::assertSame($before, $this->creditsFree());
    }

    #[Test]
    public function eachOwnerIsEmailedInTheirOwnLanguageWithoutTheReasonBothTimes(): void
    {
        $this->stop();
        self::mockTime(new DateTimeImmutable('2026-11-22T08:00:00+00:00'));
        $this->resume();

        $mailer = self::service(UserMailer::class);
        $named = ['{organisation}' => 'Ìrè Events'];
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');

        foreach (['messagesStopped' => self::NOW, 'messagesResumed' => '2026-11-22T08:00:00+00:00'] as $prefix => $at) {
            $subject = $mailer->line($prefix . '.subject', 'en', $named);
            $mails = Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && $subject === $message->getSubject());
            self::assertCount(1, $mails, $prefix);
            $mail = Type\instance_of(Email::class)->coerce($mails[0]);
            $body = (string) $mail->getTextBody();
            self::assertSame('owner@ire.events', $mail->getTo()[0]->getAddress());
            self::assertSame($mailer->line($prefix . '.body', 'en', [...$named, '{when}' => $mailer->moment(new DateTimeImmutable($at), $owner, 'en')]), Str\split($body, "\n\n")[0]);
            self::assertStringNotContainsString(self::REASON, $body);
        }
    }

    #[Test]
    public function letGoRecordsSupportAndTheReason(): void
    {
        $this->stop();
        $resume = $this->resume(['--reason' => 'Host fixed their consent']);

        self::assertSame(0, $resume->getStatusCode());
        $entry = $this->entry('organisation.messages_resumed');
        self::assertSame([Actor::Agent, 'Adaeze from support'], [$entry->getActorType(), $entry->getActorLabel()]);
        self::assertEquals(['messagesStoppedAt' => ['2026-11-21T13:20:00+00:00', null], 'reason' => [null, 'Host fixed their consent']], $entry->getChanges());
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.']);
        self::assertSame(202, $this->statusCode());
    }

    /** @return iterable<string, array{array<string, string>, string}> */
    public static function refusals(): iterable
    {
        yield 'not an id' => [['organisation' => 'ire-events'], 'That is not an organisation id.'];
        yield 'no such organisation' => [['organisation' => '0199f0c2-7a51-7c33-8d0e-3b5a9c1d2e4f'], 'No organisation has that id.'];
        yield 'no agent' => [['--agent' => ''], 'Name the agent and the reason.'];
        yield 'a blank reason' => [['--reason' => '  '], 'Name the agent and the reason.'];
    }

    /** @param array<string, string> $input */
    #[Test]
    #[DataProvider('refusals')]
    public function aRefusalSaysWhyInOneLineAndChangesNothing(array $input, string $line): void
    {
        $this->assertRefused($line, $this->stop($input));
        $this->assertRefused($line, $this->resume($input));
        self::assertNull($this->stoppedAt());
    }

    #[Test]
    public function stoppingTwiceOrLettingGoWhatIsNotStoppedIsRefused(): void
    {
        $this->assertRefused('Its messages are not stopped.', $this->resume());
        $this->stop();
        self::mockTime(new DateTimeImmutable('2026-11-22T08:00:00+00:00'));
        $this->assertRefused('Its messages were already stopped on 2026-11-21 13:20:00 UTC.', $this->stop());
        self::assertSame(1, self::em()->getRepository(AuditEntry::class)->count(['action' => 'organisation.messages_stopped']));
    }

    #[Test]
    public function aDeletedOrganisationIsRefused(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE organisations SET deleted_at = '2026-11-20 10:00:00' WHERE id = :id", ['id' => $this->organisation->getId()->toRfc4122()]);

        $this->assertRefused('It was deleted on 2026-11-20 10:00:00 UTC.', $this->stop());
    }

    #[Test]
    public function anEventHappeningNowRefusesItUnlessTheRiskCannotWait(): void
    {
        self::mockTime(new DateTimeImmutable('2030-11-14T16:00:00+00:00'));

        $this->assertRefused("Amara & Tobi's wedding is happening now, until 2030-11-15 01:00:00 UTC. Add --during-event only for a risk that cannot wait, never for non-payment (Terms 7.4).", $this->stop());
        self::assertSame(0, $this->stop(['--during-event' => true])->getStatusCode());
        self::assertSame([null, true], $this->entry('organisation.messages_stopped')->getChanges()['duringEvent'] ?? null);
    }

    #[Test]
    public function theHelpSaysWhatTheFlagIsFor(): void
    {
        $definition = new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find('app:stop-sending')->getDefinition();

        self::assertSame('Only for a risk that cannot wait, never for non-payment (Terms 7.4).', $definition->getOption('during-event')->getDescription());
    }

    #[Test]
    public function aScheduledMessagesSendNowWhileStoppedIsRefusedAndNothingIsQueuedOrHeld(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'goes' => 'later', 'at' => self::LATER]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->stop();

        $refused = $this->as($this->owner, 'POST', $this->messages() . '/' . Type\string()->coerce($sent['id']) . '/send-now');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/messages_stopped', $refused['type'] ?? null);
        self::assertSame(0, $this->rowsOf("SELECT COUNT(*) FROM notification_deliveries WHERE recipient_kind = 'guest'"));
        self::assertSame(100000, $this->creditsFree());
    }

    #[Test]
    public function anInvitationToJoinWhileStoppedIsRefusedAndNoneIsQueued(): void
    {
        $this->stop();

        $refused = $this->invite('kemi@example.test');

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/messages_stopped', $refused['type'] ?? null);
        self::assertSame(0, $this->rowsOf('SELECT COUNT(*) FROM invitations'));
        self::assertSame(0, $this->rowsOf("SELECT COUNT(*) FROM notification_deliveries WHERE type = 'mail.invitation'"));
    }

    #[Test]
    public function anInvitationToJoinQueuedBeforeTheStopIsNotSentAfterIt(): void
    {
        $this->invite('kemi@example.test');
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $this->stop();
        $this->work();

        self::assertSame([['cancelled', 'messages_stopped']], $this->outcomesOf('mail.invitation'));
        self::assertSame('messages stopped', self::service(Connection::class)->fetchOne('SELECT last_error FROM notification_deliveries WHERE type = :type', ['type' => 'mail.invitation']));
        self::assertSame([], Vec\filter(self::getMailerMessages(), static fn (object $message): bool => $message instanceof Email && 'kemi@example.test' === $message->getTo()[0]->getAddress()));
    }

    #[Test]
    public function aMembersOwnMailQueuedWhileStoppedStillGoes(): void
    {
        $this->stop();
        self::em()->wrapInTransaction(static fn () => self::service(UserMailer::class)->send(AccountMail::PasswordChanged, 'owner@ire.events', 'en', 'password.changed.subject', ['Your password was changed.']));
        $this->work();

        self::assertSame([['sent', null]], $this->outcomesOf(AccountMail::PasswordChanged->typeName()));
    }

    private function assertRefused(string $line, CommandTester $command): void
    {
        self::assertNotSame(0, $command->getStatusCode());
        self::assertSame($line . "\n", $command->getDisplay(true));
    }

    /** @param array<string, string|true> $input */
    private function stop(array $input = []): CommandTester
    {
        return $this->console('app:stop-sending', $input);
    }

    /** @param array<string, string|true> $input */
    private function resume(array $input = []): CommandTester
    {
        return $this->console('app:resume-sending', $input);
    }

    /** @param array<string, string|true> $input */
    private function console(string $name, array $input): CommandTester
    {
        self::em()->clear();
        $command = $this->command($name);
        $command->execute([
            'organisation' => $this->organisation->getId()->toRfc4122(),
            '--agent' => 'Adaeze from support',
            '--reason' => self::REASON,
            ...$input,
        ]);

        return $command;
    }

    private function command(string $name): CommandTester
    {
        return new CommandTester(new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find($name));
    }

    private function entry(string $action): AuditEntry
    {
        return self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectId' => $this->organisation->getId()]) ?? self::fail('no entry');
    }

    private function stoppedAt(): mixed
    {
        return self::service(Connection::class)->fetchOne('SELECT messages_stopped_at FROM organisations WHERE id = :id', ['id' => $this->organisation->getId()->toRfc4122()]);
    }

    private function rowsOf(string $sql): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne($sql));
    }

    /** @return list<string> */
    private function deliveryIds(string $messageId): array
    {
        return Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT id FROM notification_deliveries WHERE source_id = :id', ['id' => $messageId]));
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /** @return list<array<string, mixed>> */
    private function toGuests(): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => Iter\contains(['guest'], $sent['recipient']->kind->value));
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id)['message'] ?? null);
    }

    /** @return list<array<string, mixed>> */
    private function deliveries(string $id): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->shown($id)['deliveries']);
    }

    /** @return list<mixed> */
    private function column(string $name, string $id): array
    {
        return Vec\map($this->deliveries($id), static fn (array $row): mixed => $row[$name]);
    }

    /** @param array<string, mixed> $body */
    private function send(array $body): array
    {
        return $this->as($this->owner, 'POST', $this->messages(), $body);
    }

    private function add(string $name, ?string $email): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function changeMobile(string $guestId, string $mobile): void
    {
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
        $guest->setMobile($mobile);
        self::em()->flush();
    }

    private function setCredits(int $credits): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function creditsFree(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance - credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
    }

    private function live(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /**
     * @param ?array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    /** @return array<string, mixed> */
    private function invite(string $email): array
    {
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => SeededRole::Member]) ?? self::fail('no role');

        return $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/members/invite', ['email' => $email, 'roleId' => $role->getId()->toRfc4122()]);
    }

    /** @return list<array{0: mixed, 1: mixed}> */
    private function outcomesOf(string $type): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT status, not_sent_reason FROM notification_deliveries WHERE type = :type', ['type' => $type]),
            static fn (array $row): array => [$row['status'], $row['not_sent_reason']],
        );
    }
}
