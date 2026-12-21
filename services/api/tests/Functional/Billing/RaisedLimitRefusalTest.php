<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Entitlements;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedHardLimits;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-169213: while support's raise is the value in force, a refusal names it, Soirely support, its end and the plan's own value. */
final class RaisedLimitRefusalTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string ENDS_AT = '2026-12-19T00:00:00+00:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-11T10:42:00Z'));
        self::getContainer()->set('cache.entitlements', new ArrayAdapter(clock: new Clock()));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->owner->setTimezone('Europe/London');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'GB', 'Europe/London');
        self::em()->flush();
        self::service(ScriptedHardLimits::class)->enforce();
    }

    #[Test]
    public function aLiveEventPastARaiseNamesItsValueSupportItsEndAndThePlansAndTheFirstToEndBeforeIt(): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $first = $this->live('2026-12-12T23:00');
        $this->live('2026-12-24T23:00');
        $this->live('2026-12-25T23:00');
        $this->live('2026-12-26T23:00');

        $this->makeLive($this->event('2026-12-27T23:00'));

        self::assertSame(403, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('Not made live. Soirely support raised your limit to 4 events live or paused at a time, until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 2.', $this->last()['detail'] ?? null);
        self::assertSame([4, 4, ['planAllowed' => 2, 'endsAt' => self::ENDS_AT, 'until' => 'Friday 18 Dec at 23:59 GMT']], [$this->last()['used'] ?? null, $this->last()['allowed'] ?? null, $this->last()['raised'] ?? null]);
        self::assertSame($first, Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id']);
    }

    #[Test]
    #[TestWith([false])]
    #[TestWith([true])]
    public function aRefusalNamesThePlanInTheRequestedLanguage(bool $raised): void
    {
        if ($raised) {
            $this->raise(CatalogueLimit::LiveEvents, 3);
            $this->live('2026-12-26T23:00');
        }

        $this->live('2026-12-24T23:00');
        $this->live('2026-12-25T23:00');
        $draft = $this->event('2026-12-27T23:00');

        foreach (['es' => 'plan Gratuito', 'fr' => 'forfait Gratuit', 'pt' => 'plano Gratuito'] as $locale => $plan) {
            $refusal = $this->as('POST', '/api/events/' . $draft . '/make-live', locale: $locale);

            self::assertSame(403, $this->statusCode());
            self::assertStringContainsString($plan, Type\string()->coerce($refusal['detail'] ?? null));
            self::assertSame('free', $refusal['plan'] ?? null);
        }
    }

    #[Test]
    public function theFirstToEndOutlastingTheRaiseIsNotNamedSinceThePlansValueIsBackByThen(): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->live('2026-12-20T22:00');
        $this->live('2026-12-24T23:00');
        $this->live('2026-12-25T23:00');
        $this->live('2026-12-26T23:00');

        $this->makeLive($this->event('2026-12-27T23:00'));

        self::assertSame(403, $this->statusCode());
        self::assertNotNull($this->last()['raised'] ?? null);
        self::assertNull($this->last()['event'] ?? null);
    }

    #[Test]
    public function onceTheRaiseHasEndedTheRefusalIsThePlansAndNamesNoEventWhileMoreAreLiveThanItAllows(): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->live('2026-12-12T23:00');
        $this->live('2026-12-24T23:00');
        $this->live('2026-12-25T23:00');
        $this->live('2026-12-26T23:00');
        $override = self::em()->getRepository(SupportOverride::class)->findOneBy([]) ?? self::fail('no override');
        $override->setEndedAt(new DateTimeImmutable('2026-12-11T10:30:00Z'));
        self::em()->flush();
        self::service(Entitlements::class)->forget($this->organisation->getId());

        $this->makeLive($this->event('2026-12-27T23:00'));

        self::assertSame(403, $this->statusCode());
        self::assertSame('Not made live. Your Free plan allows 2 events to be live or paused at a time.', $this->last()['detail'] ?? null);
        self::assertSame([4, 2, null, null], [$this->last()['used'] ?? null, $this->last()['allowed'] ?? null, $this->last()['raised'] ?? null, $this->last()['event'] ?? null]);
    }

    #[Test]
    public function aCachedRaiseEndsOnItsDateWithoutEndNow(): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->live('2026-12-24T23:00');
        $this->live('2026-12-25T23:00');
        $this->live('2026-12-26T23:00');
        $this->live('2026-12-27T23:00');
        $draft = $this->event('2026-12-28T23:00');
        self::service(Entitlements::class)->forget($this->organisation->getId());

        self::mockTime('2026-12-18T23:59:30Z');
        $this->makeLive($draft);
        self::assertSame(403, $this->statusCode());
        self::assertSame(4, $this->last()['allowed'] ?? null);
        self::assertNotNull($this->last()['raised'] ?? null);

        self::mockTime(self::ENDS_AT);
        $this->makeLive($draft);
        self::assertSame(403, $this->statusCode());
        self::assertSame('Not made live. Your Free plan allows 2 events to be live or paused at a time.', $this->last()['detail'] ?? null);
        self::assertSame([4, 2, null, null], [$this->last()['used'] ?? null, $this->last()['allowed'] ?? null, $this->last()['raised'] ?? null, $this->last()['event'] ?? null]);
    }

    #[Test]
    public function aRaiseThePlanAlreadyGivesReadsAsThePlansRefusal(): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 2);
        $first = $this->live('2026-12-12T23:00');
        $this->live('2026-12-24T23:00');

        $this->makeLive($this->event('2026-12-27T23:00'));

        self::assertSame(403, $this->statusCode());
        self::assertSame('Not made live. Your Free plan allows 2 events to be live or paused at a time.', $this->last()['detail'] ?? null);
        self::assertNull($this->last()['raised'] ?? null);
        self::assertSame($first, Type\shape(['id' => Type\string()], true)->coerce($this->last()['event'] ?? null)['id']);
    }

    #[Test]
    public function aGuestPastRaisedPeopleAndAnInvitationPastRaisedSeatsSayTheSame(): void
    {
        $this->raise(CatalogueLimit::GuestsPerEvent, 150);
        $this->raise(CatalogueLimit::TeamSeats, 4);
        $event = $this->event('2026-12-27T23:00');
        self::service(Connection::class)->executeStatement(
            "INSERT INTO guests (id, event_id, full_name, name_key, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, 150) AS n",
            ['event' => $event],
        );

        $this->as('POST', '/api/events/' . $event . '/guests', ['fullName' => 'Bisi Okoro', 'companions' => []]);

        self::assertSame(403, $this->statusCode());
        self::assertSame('Not added. Soirely support raised your limit to 150 people per event, until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 100.', $this->last()['detail'] ?? null);

        $raised = $this->last()['raised'] ?? null;
        $room = $this->as('GET', '/api/events/' . $event . '/guests/room');
        self::assertSame(200, $this->statusCode());
        self::assertSame([150, 150, $raised], [$room['allowed'] ?? null, $room['people'] ?? null, $room['raised'] ?? null]);

        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]));
        foreach (['ada@example.com', 'ben@example.com', 'cleo@example.com', 'dayo@example.com'] as $email) {
            $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/members/invite', ['email' => $email, 'roleId' => $role->getId()->toRfc4122()]);
        }

        self::assertSame(403, $this->statusCode());
        self::assertSame('Not sent. Soirely support raised your limit to 4 team seats, until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 3.', $this->last()['detail'] ?? null);
        self::assertSame(['planAllowed' => 3, 'endsAt' => self::ENDS_AT, 'until' => 'Friday 18 Dec at 23:59 GMT'], $this->last()['raised'] ?? null);
    }

    private function raise(CatalogueLimit $limit, int $value): void
    {
        $override = new SupportOverride($this->organisation, $limit, null, $value, new DateTimeImmutable(self::ENDS_AT), $this->owner, 'A wedding on Saturday', new DateTimeImmutable('2026-12-11T10:00:00Z'));
        self::em()->persist($override);
        self::em()->flush();
        self::service(Entitlements::class)->forget($this->organisation->getId());
    }

    private function event(string $endsAt): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Gala ending ' . $endsAt, 'type' => 'wedding', 'startsAt' => '2026-12-12T18:00', 'endsAt' => $endsAt, 'timeZone' => 'Europe/London', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);

        return $id;
    }

    private function live(string $endsAt): string
    {
        $id = $this->event($endsAt);
        $this->makeLive($id);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function makeLive(string $id): void
    {
        $this->as('POST', '/api/events/' . $id . '/make-live');
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, string $locale = 'en'): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => $locale,
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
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
