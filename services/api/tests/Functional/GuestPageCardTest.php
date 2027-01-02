<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** See the invitation card on the guest's own page (sc-203585). */
final class GuestPageCardTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-10-03T09:00:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => 'Owambe', 'type' => 'party', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->eventId = Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id'];
        $this->set("hosts = '[\"Kemi\"]'");
        $this->as('POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return iterable<string, array{string, bool}> */
    public static function phases(): iterable
    {
        yield 'live' => ["status = 'live'", true];
        yield 'paused' => ["status = 'paused', paused_at = '2026-10-02 09:00:00'", true];
        yield 'finished' => ["status = 'ended', starts_at = '2026-10-01 09:00:00', ends_at = '2026-10-01 20:00:00', starts_at_utc = '2026-10-01 08:00:00', ends_at_utc = '2026-10-01 19:00:00', ended_at = '2026-10-01 19:00:00'", true];
        yield 'called off' => ["status = 'ended', ended_at = '2026-10-02 09:00:00'", false];
        yield 'draft' => ["status = 'draft', made_live_at = NULL", false];
    }

    #[Test]
    #[DataProvider('phases')]
    public function theCardOpensWhileTheEventIsLivePausedOrFinished(string $event, bool $opens): void
    {
        $token = $this->token($this->add());
        $photoKey = $this->withCover(on: true);
        $this->set($event);

        $page = $this->open($token);

        if (200 !== $this->statusCode()) {
            self::assertFalse($opens, Json\encode($page));

            return;
        }

        self::assertArrayHasKey('card', $page);
        self::assertSame($opens, null !== $page['card']);

        if ($opens) {
            $card = Type\shape(['url' => Type\string(), 'width' => Type\int(), 'height' => Type\int(), 'description' => Type\nullable(Type\string()), 'outOfDate' => Type\bool()])->coerce($page['card']);
            self::assertStringEndsWith($photoKey . '/large.webp', $card['url']);
            self::assertSame([1080, 1920, 'Our card'], [$card['width'], $card['height'], $card['description']]);
        }
    }

    #[Test]
    public function withTheSwitchOffThePageKeepsItsCoverAndSaysNothingOfACard(): void
    {
        $token = $this->token($this->add());
        $this->withCover(on: false);

        $page = $this->open($token);

        self::assertNull($page['card'] ?? null);
        self::assertSame(['position', 'description', 'sizes'], Vec\keys(Type\shape(['cover' => Type\dict(Type\string(), Type\mixed())], true)->coerce($page['event'] ?? null)['cover']));
    }

    #[Test]
    public function aGuestIsToldWhenTheEventHasMovedOnSinceTheCard(): void
    {
        $token = $this->token($this->add());
        $this->withCover(on: true);
        self::assertFalse($this->isOutOfDate($token));

        $this->as('GET', '/api/events/' . $this->eventId);
        $this->as('PATCH', '/api/events/' . $this->eventId, ['venue' => ['name' => 'The Landmark', 'address' => null]], (string) $this->client->getResponse()->headers->get('ETag'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertTrue($this->isOutOfDate($token));
    }

    #[Test]
    public function aRemovedGuestsLinkStillOpensTheCardDuringUndo(): void
    {
        $guest = $this->add();
        $token = $this->token($guest);
        $this->withCover(on: true);

        $this->as('DELETE', '/api/events/' . $this->eventId . '/guests/' . $guest);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        self::assertNotNull($this->open($token)['card'] ?? null);
    }

    #[Test]
    public function anUnknownLinkSaysNothingOfTheCard(): void
    {
        $this->withCover(on: true);

        $page = $this->open('not-a-link');

        self::assertSame(404, $this->statusCode());
        self::assertArrayNotHasKey('card', $page);
    }

    private function isOutOfDate(#[SensitiveParameter] string $token): bool
    {
        return Type\shape(['outOfDate' => Type\bool()], true)->coerce($this->open($token)['card'] ?? null)['outOfDate'];
    }

    private function set(string $columns): void
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET ' . $columns . ' WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();
    }

    private function withCover(bool $on): string
    {
        $photoKey = 'event_cover/' . $this->eventId . '/' . Uuid::v7()->toRfc4122();
        self::service(Connection::class)->executeStatement(
            <<<'SQL'
                INSERT INTO event_covers (event_id, photo_key, position, description, width, height, guests_can_open, saved_starts_at, saved_ends_at, saved_venue_name, saved_venue_address, created_at, updated_at)
                SELECT id, :photo, 50, 'Our card', 1080, 1920, :guestsCanOpen, starts_at_utc, ends_at_utc, venue_name, venue_address, NOW(), NOW() FROM events WHERE id = :id
                SQL,
            ['id' => $this->eventId, 'photo' => $photoKey, 'guestsCanOpen' => $on ? 'true' : 'false'],
        );

        return $photoKey;
    }

    private function add(): string
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Bisi Adewale', 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
    }

    private function token(string $guest): string
    {
        $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Str\after(Type\string()->coerce($this->last()['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    /** @return array<string, mixed> */
    private function open(#[SensitiveParameter] string $token): array
    {
        $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));

        return $this->last();
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null, string $ifMatch = ''): void
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_IF_MATCH' => $ifMatch,
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));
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
