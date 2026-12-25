<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class WhatsAppConsentTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array TICK = [
        'label' => 'Send me updates on WhatsApp',
        'line' => 'Soirely sends them on behalf of Ìrè Events. Reply STOP at any time to end them.',
        'language' => 'en',
    ];

    private const array SWITCH = [
        'label' => 'WhatsApp',
        'line' => 'Soirely sends updates on WhatsApp on behalf of Ìrè Events. Reply STOP at any time to end them.',
        'language' => 'en',
    ];

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-30T09:15:00+00:00'));
        $this->owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live();
    }

    #[Test]
    public function theTickIsRecordedWhenTheAnswerGoesWithItsTimeAndItsWordsAsShown(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        self::assertTrue($this->offered($guest));

        $page = $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame([['checkAndSend', 'Send me updates on WhatsApp', self::TICK['line'], 'en', '2026-11-30 09:15:00', $guest]], $this->consents());
        self::assertSame(['offered' => false], $page['whatsApp'] ?? null);
    }

    #[Test]
    public function sendingTwiceRecordsOneAgreement(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');

        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);
        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertCount(1, $this->consents());
    }

    #[Test]
    public function aRefusedSendRecordsNoAgreement(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');

        $this->reply($guest, ['answer' => 'perhaps', 'whatsApp' => self::TICK]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([], $this->consents());
        self::assertTrue($this->offered($guest));
    }

    #[Test]
    public function aTickWithoutItsWordsIsRefusedAndRecordsNothing(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');

        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => [...self::TICK, 'line' => ' ']]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([], $this->consents());
        self::assertSame('noReply', $this->guest($guest)->getReply()?->value ?? 'noReply');
    }

    #[Test]
    public function leftUntickedNothingIsRecordedAndTheBoxShowsAgain(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');

        $page = $this->reply($guest, ['answer' => 'coming']);

        self::assertSame([], $this->consents());
        self::assertSame(['offered' => true], $page['whatsApp'] ?? null);
    }

    #[Test]
    public function aGuestWithNoMobileNumberIsNotOfferedTheBoxAndATickRecordsNothing(): void
    {
        $guest = $this->add('Emeka Nwosu', null);
        self::assertFalse($this->offered($guest));

        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->consents());
    }

    #[Test]
    public function theSwitchIsOffUntilTheGuestAgreesAndTurningItOnRecordsTheRowsWords(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        self::assertSame(['onRecord' => true, 'on' => false], $this->channel($this->yourMessages('POST', ['guestToken' => $this->link($guest)]), 'whatsApp'));

        $answer = $this->yourMessages('PUT', ['guestToken' => $this->link($guest), 'channel' => 'whatsApp', 'on' => true, 'whatsApp' => self::SWITCH]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame(['onRecord' => true, 'on' => true], $this->channel($answer, 'whatsApp'));
        self::assertSame([['yourMessages', 'WhatsApp', self::SWITCH['line'], 'en', '2026-11-30 09:15:00', $guest]], $this->consents());
    }

    #[Test]
    public function theSwitchTurnedOnWithoutItsWordsIsRefusedAndRecordsNothing(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');

        $this->yourMessages('PUT', ['guestToken' => $this->link($guest), 'channel' => 'whatsApp', 'on' => true]);

        self::assertSame(422, $this->statusCode());
        self::assertSame([], $this->consents());
    }

    #[Test]
    public function turningTheSwitchOffIsAnOptOutAndTheGuestsOwnWordLiftsIt(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        $off = $this->yourMessages('PUT', ['guestToken' => $this->link($guest), 'channel' => 'whatsApp', 'on' => false]);
        self::assertSame(['onRecord' => true, 'on' => false], $this->channel($off, 'whatsApp'));
        self::assertTrue($this->offered($guest));
        self::assertNull($this->details($this->owner, $guest)['whatsAppConsent']);

        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertFalse($this->offered($guest));
        self::assertSame(0, (int) self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM guest_suppressions WHERE channel = 'whatsapp'"));
        self::assertCount(2, $this->consents());
    }

    /** @return iterable<string, array{string}> */
    public static function hows(): iterable
    {
        yield 'in person' => ['inPerson'];
        yield 'by phone' => ['byPhone'];
        yield 'in writing' => ['inWriting'];
    }

    #[Test]
    #[DataProvider('hows')]
    public function aHostRecordsTheAgreementAsTheirsWithHowTheGuestAgreed(string $how): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        self::assertNull($this->details($this->owner, $guest)['whatsAppConsent']);

        $answer = $this->as($this->owner, 'POST', $this->consentPath($guest), ['how' => $how]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame(
            ['at' => '2026-11-30T10:15:00+01:00', 'by' => 'host', 'how' => $how, 'recordedBy' => 'Funmi Adeyemi'],
            Type\dict(Type\string(), Type\mixed())->coerce($answer['guest'] ?? null)['whatsAppConsent'],
        );
        self::assertFalse($this->offered($guest));
    }

    #[Test]
    public function theGuestsOwnAgreementShowsToTheHostAsTheirs(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertSame(['at' => '2026-11-30T10:15:00+01:00', 'by' => 'guest', 'how' => null, 'recordedBy' => null], $this->details($this->owner, $guest)['whatsAppConsent']);
    }

    #[Test]
    public function aHostsRecordIsRefusedOnceTheNumberHasStoppedWhatsApp(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->yourMessages('PUT', ['guestToken' => $this->link($guest), 'channel' => 'whatsApp', 'on' => false]);

        $answer = $this->as($this->owner, 'POST', $this->consentPath($guest), ['how' => 'inPerson']);

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::WhatsAppOptedOut->type(), $answer['type'] ?? null);
        self::assertSame([], $this->consents());
    }

    #[Test]
    public function aHostsRecordIsAcceptedWhenTheNumberHasStoppedOnlyTexts(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->yourMessages('PUT', ['guestToken' => $this->link($guest), 'channel' => 'texts', 'on' => false]);
        self::assertSame(1, (int) self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM guest_suppressions WHERE channel = 'sms'"));

        $answer = $this->as($this->owner, 'POST', $this->consentPath($guest), ['how' => 'inPerson']);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame(['host'], Vec\map($this->consents(), static fn (array $row): mixed => $row[0]));
    }

    #[Test]
    public function aHostsRecordNeedsHowAndAMobileNumber(): void
    {
        $withNumber = $this->add('Emeka Nwosu', '0803 123 4567');
        $withoutNumber = $this->add('Ada Obi', null);

        $this->as($this->owner, 'POST', $this->consentPath($withNumber), []);
        self::assertSame(422, $this->statusCode());
        $this->as($this->owner, 'POST', $this->consentPath($withoutNumber), ['how' => 'byPhone']);
        self::assertSame(422, $this->statusCode());

        self::assertSame([], $this->consents());
    }

    #[Test]
    public function withGuestsReadAloneTheRecordIsRefusedAndTheAgreementLeftOut(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);
        $viewer = $this->member('viewer@ire.events');

        $this->as($viewer, 'POST', $this->consentPath($guest), ['how' => 'inPerson']);
        self::assertSame(403, $this->statusCode());

        $viewed = $this->details($viewer, $guest);
        self::assertSame(200, $this->statusCode());
        self::assertFalse(Iter\contains_key($viewed, 'whatsAppConsent'));
        self::assertCount(1, $this->consents());
    }

    #[Test]
    public function theAgreementIsKeptByTheNumbersHashAlone(): void
    {
        $guest = $this->add('Emeka Nwosu', '0803 123 4567');
        $this->reply($guest, ['answer' => 'coming', 'whatsApp' => self::TICK]);

        self::assertStringNotContainsString('803', Json\encode(self::service(Connection::class)->fetchAllAssociative('SELECT number_hash FROM guest_whatsapp_consents')));
    }

    /** @return list<list<mixed>> source, label, line, language, recorded at and guest of each agreement, oldest first */
    private function consents(): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT source, label, line, language, recorded_at, guest_id FROM guest_whatsapp_consents ORDER BY recorded_at, id'),
            static fn (array $row): array => Vec\values($row),
        );
    }

    private function offered(string $guest): bool
    {
        $page = $this->guestPage('/api/guest-links/page', ['token' => $this->link($guest)]);

        return Type\shape(['offered' => Type\bool()])->coerce($page['whatsApp'] ?? null)['offered'];
    }

    /** @param array<string, mixed> $body */
    private function reply(string $guest, array $body): array
    {
        return $this->guestPage('/api/guest-links/reply', ['token' => $this->link($guest), ...$body]);
    }

    /** @param array<string, mixed> $body */
    private function yourMessages(string $method, array $body): array
    {
        $this->client->request($method, '/api/your-messages', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));

        return $this->last();
    }

    /** @param array<string, mixed> $body */
    private function guestPage(string $path, array $body): array
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));

        return $this->last();
    }

    private function channel(mixed $answer, string $channel): mixed
    {
        return Type\shape(['channels' => Type\dict(Type\string(), Type\shape(['onRecord' => Type\bool(), 'on' => Type\bool()]))], true)->coerce($answer)['channels'][$channel] ?? null;
    }

    /** @return array<string, mixed> */
    private function details(User $as, string $guest): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as($as, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest)['guest'] ?? null);
    }

    private function consentPath(string $guest): string
    {
        return '/api/events/' . $this->eventId . '/guests/' . $guest . '/whatsapp-consent';
    }

    private function link(string $guest): string
    {
        self::em()->clear();

        return $this->guest($guest)->getLinkToken() ?? self::fail('no link');
    }

    private function guest(string $id): Guest
    {
        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function add(string $name, ?string $mobile): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => $name,
            ...null === $mobile ? [] : ['mobile' => ['countryCode' => 'NG', 'number' => $mobile]],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function live(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address, string $name = 'Person'): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, EventRole::CanView);

        return $user;
    }

    /** @param ?array<string, mixed> $body */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: match ($body) {
            null => null,
            [] => '{}',
            default => Json\encode($body),
        });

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
