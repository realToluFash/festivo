<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\Plan;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-3954: every ticked channel that can reach a person tells them, and WhatsApp instead of SMS on one phone. */
final class GuestChannelRuleTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array TICKS = [
        'nothing' => [[], [], 0, []],
        'email' => [['email'], ['email' => 3], 0, ['Dayo', 'Ebere', 'Femi']],
        'sms' => [['sms'], ['sms' => 4], 0, ['Chidi', 'Femi']],
        'whatsapp' => [['whatsapp'], ['whatsapp' => 2], 0, ['Bisi', 'Chidi', 'Ebere', 'Femi']],
        'email and sms' => [['email', 'sms'], ['email' => 3, 'sms' => 4], 0, ['Femi']],
        'email and whatsapp' => [['email', 'whatsapp'], ['email' => 3, 'whatsapp' => 2], 0, ['Ebere', 'Femi']],
        'sms and whatsapp' => [['sms', 'whatsapp'], ['sms' => 2, 'whatsapp' => 2], 2, ['Chidi', 'Femi']],
        'all three' => [['email', 'sms', 'whatsapp'], ['email' => 3, 'sms' => 2, 'whatsapp' => 2], 2, ['Femi']],
    ];

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    /** @return iterable<string, array{string}> the ticks; TICKS has each channel's count, how many WhatsApp tells instead of SMS, and who no ticked channel tells */
    public static function ticks(): iterable
    {
        foreach (Vec\keys(self::TICKS) as $case) {
            yield $case => [$case];
        }
    }

    #[Test]
    #[DataProvider('ticks')]
    public function eachCombinationOfTicksTellsEachPersonOnEveryTickedChannelThatReachesThem(string $case): void
    {
        [$channels, $told, $instead, $untold] = self::TICKS[$case];

        $this->everyKindOfGuest();

        $check = $this->check($channels);
        $sent = $this->send($channels);

        self::assertSame(6, $check['people'], Json\encode($check));
        self::assertSame([$told['email'] ?? 0, $told['sms'] ?? 0, $told['whatsapp'] ?? 0], [$check['toldByEmail'], $check['toldByTexts'], $check['toldByWhatsApp']]);
        self::assertSame($instead, $check['insteadOfTexts']);
        self::assertSame(Iter\contains($channels, 'sms') ? $this->check(['sms'])['toldByTexts'] : 0, $check['toldByTexts'] + $check['insteadOfTexts']);
        self::assertSame($untold, Vec\sort(Vec\map(self::rows($check['cantBeTold']), static fn (array $row): mixed => $row['name'])));
        self::assertSame($told, $sent['queued'], Json\encode($sent));
    }

    #[Test]
    public function whoATextWouldHaveReachedIsMarkedSmsOffWhileSmsIsNotTicked(): void
    {
        $this->everyKindOfGuest();

        self::assertSame([['Dayo', true], ['Ebere', true], ['Femi', false]], self::smsOff($this->check(['email'])));
        self::assertSame([['Bisi', true], ['Chidi', false], ['Ebere', true], ['Femi', false]], self::smsOff($this->check(['whatsapp'])));
        self::assertSame([['Femi', false]], self::smsOff($this->check(['email', 'sms'])));
    }

    #[Test]
    public function aPersonWhoAgreedToWhatsAppGetsItAndNotTheText(): void
    {
        $this->add('Ada', 'ada@example.test', '+2348031234567', agreed: true);
        $this->add('Bisi', null, '+2348037654321');

        $sent = $this->send(['sms', 'whatsapp']);
        $this->work();

        self::assertSame(['sms' => 1, 'whatsapp' => 1], $sent['queued']);
        self::assertSame(['+2348031234567'], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $one): string => $one['to']));
        self::assertSame(['+2348037654321'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
        self::assertSame([['Ada', 'whatsapp', null], ['Bisi', 'sms', null], ['Bisi', 'whatsapp', 'no_whatsapp_consent']], Vec\sort(Vec\map(
            self::rows($this->deliveries(Type\string()->coerce($sent['id']))),
            static fn (array $row): array => [$row['name'], $row['channel'], $row['reason']],
        )));
    }

    /** @return iterable<string, array{string}> */
    public static function goes(): iterable
    {
        yield 'after the ten seconds' => ['countdown'];
        yield 'at once' => ['now'];
    }

    #[Test]
    #[DataProvider('goes')]
    public function sendWithoutWhatsAppTextsNobodyTheCheckDidNotShow(string $goes): void
    {
        $this->add('Ada', 'ada@example.test', '+2348031234567', agreed: true);
        $this->add('Bisi', null, '+2348037654321');
        self::assertSame(1, $this->check(['email', 'sms', 'whatsapp'])['toldByTexts'] ?? null);

        $this->send(['email', 'sms', 'whatsapp'], ['goes' => $goes, 'without' => ['whatsapp']]);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:11+00:00'));
        $this->work();

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(['+2348037654321'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function theCreditsCountEachPhoneOnce(): void
    {
        $this->add('Ada', null, '+2348031234567', agreed: true);

        $both = $this->check(['sms', 'whatsapp']);
        $whatsApp = $this->check(['whatsapp']);

        self::assertSame(0, $both['toldByTexts'], Json\encode($both));
        self::assertSame(1, $both['insteadOfTexts']);
        self::assertSame($whatsApp['credits'], $both['credits']);
    }

    #[Test]
    public function aPersonWhoStoppedTextsButAgreedToWhatsAppIsToldByWhatsAppAndNotCountedAsInstead(): void
    {
        $this->add('Ada', null, '+2348031234567', agreed: true);
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348031234567', GuestSuppressionReason::OptedOut);

        $check = $this->check(['sms', 'whatsapp']);
        $smsAlone = $this->check(['sms']);

        self::assertSame([0, 1, 0], [$check['toldByTexts'], $check['toldByWhatsApp'], $check['insteadOfTexts']], Json\encode($check));
        self::assertSame([['Ada', 'opted_out']], self::reasons($smsAlone['cantBeToldByTexts']), Json\encode($smsAlone));
        self::assertSame(self::reasons($smsAlone['cantBeToldByTexts']), self::reasons($check['cantBeToldByTexts']));
    }

    #[Test]
    public function aFreePlanSendWithWhatsAppTickedGoes(): void
    {
        $this->add('Ada', null, '+2348031234567', agreed: true);
        self::assertSame(Plan::Free->value, self::service(Connection::class)->fetchOne('SELECT plan FROM subscriptions WHERE organisation_id = ?', [$this->organisation->getId()->toRfc4122()]));

        $sent = $this->send(['whatsapp']);
        $this->work();

        self::assertSame(['whatsapp' => 1], $sent['queued']);
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function withTooFewCreditsTheTextsAndWhatsAppAreHeldAndTheEmailStillGoes(): void
    {
        $this->add('Ada', 'ada@example.test', '+2348031234567', agreed: true);
        $this->add('Bisi', 'bisi@example.test', '+2348037654321');
        $this->setCredits(0);

        $sent = $this->send(['email', 'sms', 'whatsapp']);
        $this->work();

        self::assertSame(['email' => 2, 'sms' => 1, 'whatsapp' => 1], $sent['queued']);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(
            [['Ada', 'email', null], ['Ada', 'whatsapp', 'credits'], ['Bisi', 'email', null], ['Bisi', 'sms', 'credits'], ['Bisi', 'whatsapp', null]],
            Vec\sort(Vec\map(self::rows($this->deliveries(Type\string()->coerce($sent['id']))), static fn (array $row): array => [$row['name'], $row['channel'], $row['held']])),
        );
    }

    private function everyKindOfGuest(): void
    {
        $this->add('Ada', 'ada@example.test', '+2348031234567', agreed: true);
        $this->add('Bisi', 'bisi@example.test', '+2348037654321');
        $this->add('Chidi', 'chidi@example.test', null);
        $this->add('Dayo', null, '+2348039876543', agreed: true);
        $this->add('Ebere', null, '+2348034567890');
        $this->add('Femi', null, null);
    }

    /** @param list<string> $channels */
    private function check(array $channels): array
    {
        $check = $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['audience' => 'all', 'channels' => $channels]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /**
     * @param list<string>         $channels
     * @param array<string, mixed> $more
     */
    private function send(array $channels, array $more = []): array
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => $channels, ...$more]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return $sent;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    private function deliveries(string $id): mixed
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', '/api/events/' . $this->eventId . '/messages/' . $id)['message'] ?? null)['deliveries'] ?? null;
    }

    /** @return list<array{mixed, mixed}> */
    private static function reasons(mixed $rows): array
    {
        return Vec\map(self::rows($rows), static fn (array $row): array => [$row['name'], $row['reason']]);
    }

    /** @return list<array{mixed, mixed}> */
    private static function smsOff(mixed $check): array
    {
        return Vec\sort(Vec\map(self::rows(Type\dict(Type\string(), Type\mixed())->coerce($check)['cantBeTold'] ?? null), static fn (array $row): array => [$row['name'], $row['smsOff']]));
    }

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $rows): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($rows);
    }

    private function add(string $name, ?string $email, ?string $mobile, bool $agreed = false): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];

        if (null !== $mobile) {
            self::em()->clear();
            $this->guest($id)->setMobile($mobile);
            self::em()->flush();
        }

        if ($agreed) {
            self::em()->clear();
            $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
            self::service(WhatsAppConsents::class)->byHost($this->guest($id), $owner, WhatsAppConsentHow::InPerson);
        }

        self::em()->clear();

        return $id;
    }

    private function guest(string $id): Guest
    {
        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function live(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode());

        return $id;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
