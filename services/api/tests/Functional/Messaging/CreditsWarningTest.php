<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AutomaticCredits;
use App\Domain\Guest\Reminder\CreditsWarningChecker;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-163882: 48 hours before an automatic send the credits cannot cover, whoever manages billing is warned, once. */
final class CreditsWarningTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** Reply by 12 December: Reminders to answer's first send is on the 5th at 10:00 in London. */
    private const string FIRST_SEND = '2026-12-05T10:00:00+00:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-20T15:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
    }

    #[Test]
    public function aSendShortAt48HoursIsWarnedOnceInTheBellByEmailAndOnItsMessagesUntilATopUpClearsIt(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 2);
        $this->setCredits(0);

        $this->checkAt('2026-12-03T09:00:00Z');
        self::assertSame([], $this->warnings($event), 'more than 48 hours ahead, nothing is warned');

        $this->checkAt('2026-12-03T11:00:00Z');
        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame('reminders', $warnings[0]['message']);
        self::assertSame(self::FIRST_SEND, $warnings[0]['sendsAt']);
        $one = Type\positive_int()->coerce($warnings[0]['credits']);
        self::assertGreaterThan($one, $this->row($event, 'reminders')['credits'], 'the row counts every send still to go, the warning only its own');

        self::assertSame(1, $this->bellItems(), 'one bell item for the Owner');
        $email = $this->emails()[0] ?? self::fail('no email');
        self::assertSame("Not enough credits for Reminders to answer: Amara and Tobi's wedding", $email->subject);
        self::assertSame('It sends on Saturday 5 Dec at 10:00. Email goes either way.', $email->preview);
        self::assertStringContainsString(Str\format('Reminders to answer for Amara and Tobi\'s wedding sends on Saturday 5 Dec at 10:00. This send needs about %d credits, more than the account has.', $one), $email->body);
        self::assertStringContainsString('Add credits: http', $email->body);
        self::assertStringContainsString('/app/settings/plan-and-billing?organisation=', $email->body);
        self::assertStringEndsWith("You're getting this because you can manage billing at Ìrè Events. To stop these emails, turn off Messages email in Notification settings.", $email->body);
        self::assertCount(2, Str\split($email->body, 'http'), 'the email keeps one link, its button');

        $this->checkAt('2026-12-03T11:10:00Z');
        self::assertCount(1, $this->warnings($event));
        self::assertSame(1, $this->bellItems(), 'a second check raises nothing more');
        self::assertSame([], $this->emails());

        $this->setCredits(100000);
        $this->checkAt('2026-12-03T11:20:00Z');
        self::assertSame([], $this->warnings($event), 'a top-up clears the banner and the row mark');
        self::assertSame(0, $this->bellItems(), 'and the bell item');

        $this->setCredits(0);
        $this->checkAt('2026-12-03T11:30:00Z');
        self::assertSame([], $this->warnings($event), 'a cleared warning is not raised again for the same send');
    }

    #[Test]
    public function twoSendsOnTwoEventsThatEachFitButNotTogetherWarnTheLater(): void
    {
        $first = $this->live('2026-12-12');
        $this->guests($first, 1);
        $second = $this->live('2026-12-13');
        $this->guests($second, 1);
        $this->setCredits($this->firstSend($first) + $this->firstSend($second) - 1);

        $this->checkAt('2026-12-04T12:00:00Z');

        self::assertSame([], $this->warnings($first));
        self::assertCount(1, $this->warnings($second));
    }

    #[Test]
    public function theBalanceFallingInsideThe48HoursRaisesAWarning(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 2);
        $this->setCredits($this->firstSend($event));

        $this->checkAt('2026-12-04T09:00:00Z');
        self::assertSame([], $this->warnings($event), 'covered');

        $this->setCredits($this->firstSend($event) - 1);
        $this->checkAt('2026-12-04T09:05:00Z');
        self::assertCount(1, $this->warnings($event));
    }

    #[Test]
    public function aMovedSendKeepsItsWarningWithTheNewDateAndIsNotWarnedAgain(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        $id = $this->warnings($event)[0]['id'] ?? self::fail('not warned');

        self::connection()->executeStatement('UPDATE events SET reply_by = :replyBy WHERE id = :id', ['replyBy' => '2026-12-13', 'id' => $event]);
        self::em()->clear();
        $this->checkAt('2026-12-04T09:05:00Z');

        $warnings = $this->warnings($event);
        self::assertCount(1, $warnings);
        self::assertSame($id, $warnings[0]['id']);
        self::assertSame('2026-12-06T10:00:00+00:00', $warnings[0]['sendsAt']);
        self::assertSame([], $this->emails(), 'a moved send is not warned about again');
    }

    #[Test]
    public function anEmailOnlySendAndAPausedEventsSendAreNeverWarned(): void
    {
        $email = $this->live('2026-12-12');
        $this->guests($email, 2, ['email']);
        $paused = $this->live('2026-12-12');
        $this->guests($paused, 2);
        $this->as('POST', '/api/events/' . $paused . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->setCredits(0);

        $this->checkAt('2026-12-04T09:00:00Z');

        self::assertSame([], $this->warnings($email));
        self::assertSame([], $this->warnings($paused));
        self::assertSame(0, $this->bellItems());
    }

    #[Test]
    public function aSendSwitchedOffClearsItsWarning(): void
    {
        $event = $this->live('2026-12-12');
        $this->guests($event, 1);
        $this->setCredits(0);
        $this->checkAt('2026-12-04T09:00:00Z');
        self::assertCount(1, $this->warnings($event));

        $this->as('PUT', '/api/events/' . $event . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->checkAt('2026-12-04T09:05:00Z');

        self::assertSame([], $this->warnings($event));
        self::assertSame(0, $this->bellItems());
    }

    private function checkAt(string $at): void
    {
        self::service(RecordingEmailSender::class)->sent = [];
        self::mockTime(new DateTimeImmutable($at));
        $checker = self::service(CreditsWarningChecker::class);

        foreach ($checker->organisations() as $id) {
            $checker->check(Uuid::fromString($id));
        }

        $this->work();
    }

    /** @return list<array<string, mixed>> */
    private function warnings(string $eventId): array
    {
        $card = $this->as('GET', '/api/events/' . $eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['creditsWarnings'] ?? self::fail('no creditsWarnings'));
    }

    /** @return array<string, mixed> */
    private function row(string $eventId, string $key): array
    {
        $card = $this->as('GET', '/api/events/' . $eventId . '/automatic-messages');

        return Iter\first(Vec\filter(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows'] ?? []),
            static fn (array $row): bool => $key === $row['key'],
        )) ?? self::fail('no ' . $key . ' row');
    }

    private function firstSend(string $eventId): int
    {
        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');

        return Type\positive_int()->coerce(Iter\first(self::service(AutomaticCredits::class)->sends($event))['credits'] ?? null);
    }

    private function bellItems(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne("SELECT COUNT(*) FROM notification_items WHERE user_id = ? AND category = 'messages'", [$this->owner->getId()->toRfc4122()]));
    }

    /** @return list<\App\Domain\Messaging\Model\RenderedNotification> */
    private function emails(): array
    {
        return Vec\map(
            Vec\filter(self::service(RecordingEmailSender::class)->sent, fn (array $one): bool => $one['recipient']->id->equals($this->owner->getId())),
            static fn (array $one) => $one['notification'],
        );
    }

    /** @param list<string> $channels */
    private function guests(string $eventId, int $count, array $channels = ['email', 'sms']): void
    {
        foreach (Vec\range(1, $count) as $n) {
            $body = $this->as('POST', '/api/events/' . $eventId . '/guests', ['fullName' => 'Guest ' . $n, 'email' => 'guest' . $n . '@example.test']);
            self::assertSame(201, $this->statusCode(), Json\encode($body));
            $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
            self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => '+23480312345' . Str\pad_left((string) $n, 2, '0'), 'id' => $id]);
        }

        self::em()->clear();
        $sent = $this->as('POST', '/api/events/' . $eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::service(RecordingEmailSender::class)->sent = [];
    }

    private function live(string $replyBy): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara and Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, venue_name = :venue, reply_by = :replyBy WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'venue' => 'The Grand Ballroom', 'replyBy' => $replyBy, 'id' => $id]);
        self::em()->clear();
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 100 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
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
}
