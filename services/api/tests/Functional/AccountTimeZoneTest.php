<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\User\Mail\UserMailer;
use App\Domain\User\Password\PasswordChangeMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use stdClass;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mime\Email;
use Symfony\Contracts\Translation\TranslatorInterface;

final class AccountTimeZoneTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string AT = '2026-10-17 13:05:00 UTC';

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(self::AT);
    }

    /** sc-138899: CLDR's short name in the date's own locale, else its localized GMT format; never the tz database's abbreviation. */
    #[Test]
    #[DataProvider('zoneLabels')]
    public function aZoneIsNamedAsTheScreensNameIt(string $zone, string $at, string $locale, string $label): void
    {
        $user = $this->registered(Str\lowercase(Str\replace_every($zone . $locale . $at, ['/' => '', ' ' => '', ':' => '', '-' => ''])) . '@example.com', $zone);
        $mailer = self::service(UserMailer::class);
        $instant = new DateTimeImmutable($at);

        self::assertStringEndsWith(' ' . $label, $mailer->deadline($instant, $user, $locale));
        self::assertStringEndsWith(' ' . $label, $mailer->moment($instant, $user, $locale));
        self::assertStringEndsWith(' ' . $label, $mailer->stamp($instant, $user, $locale));
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function zoneLabels(): iterable
    {
        yield 'Lagos in English' => ['Africa/Lagos', '2026-10-24 13:20:00 UTC', 'en', 'GMT+1'];
        yield 'London in January' => ['Europe/London', '2026-01-15 12:00:00 UTC', 'en', 'GMT'];
        yield 'London in July' => ['Europe/London', '2026-07-15 12:00:00 UTC', 'en', 'BST'];
        yield 'Paris in January' => ['Europe/Paris', '2026-01-15 12:00:00 UTC', 'en', 'CET'];
        yield 'Paris in July' => ['Europe/Paris', '2026-07-15 12:00:00 UTC', 'en', 'CEST'];
        yield 'Dubai in English' => ['Asia/Dubai', '2026-01-15 12:00:00 UTC', 'en', 'GST'];
        yield 'Kolkata in English' => ['Asia/Kolkata', '2026-01-15 12:00:00 UTC', 'en', 'GMT+5:30'];
        yield 'Lagos in French' => ['Africa/Lagos', '2026-01-15 12:00:00 UTC', 'fr', 'UTC+1'];
        yield 'Paris in French' => ['Europe/Paris', '2026-01-15 12:00:00 UTC', 'fr', 'UTC+1'];
        yield 'Dubai in French' => ['Asia/Dubai', '2026-01-15 12:00:00 UTC', 'fr', 'UTC+4'];
        yield 'Kolkata in French' => ['Asia/Kolkata', '2026-01-15 12:00:00 UTC', 'fr', 'UTC+5:30'];
        yield 'London in January in French' => ['Europe/London', '2026-01-15 12:00:00 UTC', 'fr', 'UTC'];
        yield 'Paris in Spanish' => ['Europe/Paris', '2026-01-15 12:00:00 UTC', 'es', 'CET'];
        yield 'Dubai in Spanish' => ['Asia/Dubai', '2026-01-15 12:00:00 UTC', 'es', 'GMT+4'];
        yield 'Dubai in Portuguese' => ['Asia/Dubai', '2026-01-15 12:00:00 UTC', 'pt', 'GMT+4'];
        yield 'London in July on an en-US screen' => ['Europe/London', '2026-07-15 12:00:00 UTC', 'en-US', 'GMT+1'];
        yield 'Dubai on an en-US screen' => ['Asia/Dubai', '2026-07-15 12:00:00 UTC', 'en-US', 'GMT+4'];
        yield 'Coyhaique, a zone the ICU may not know, in English' => ['America/Coyhaique', '2026-01-15 12:00:00 UTC', 'en', 'GMT-3'];
        yield 'Coyhaique, a zone the ICU may not know, in French' => ['America/Coyhaique', '2026-01-15 12:00:00 UTC', 'fr', "UTC\u{2212}3"];
    }

    #[Test]
    public function aLagosAccountGetsItsTimesInGmtPlusOne(): void
    {
        $user = $this->registered('folake@example.com', 'Africa/Lagos');

        self::assertSame('17 October 2026 at 14:05 GMT+1', $this->moment($user, 'en'));
        self::assertSame('17 octobre 2026 à 14:05 UTC+1', $this->moment($user, 'fr'));
    }

    #[Test]
    public function anAccountWithNoneGetsUtcLabelled(): void
    {
        $user = $this->registered('nobody@example.com', null);

        self::assertSame('17 October 2026 at 13:05 UTC', $this->moment($user, 'en'));
        self::assertStringEndsWith(' 13:05 UTC', $this->moment($user, 'fr'));
        self::assertStringEndsWith(' 13:05 UTC', self::service(UserMailer::class)->deadline(new DateTimeImmutable(self::AT), $user, 'en-US'));
    }

    /** The clock is two-digit in every locale, as a deadline beside it is: Spanish's own pattern writes "4:05". */
    #[Test]
    public function anEarlyHourKeepsItsLeadingZeroInEveryLocale(): void
    {
        $user = $this->registered('early@example.com', null);

        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            $moment = self::service(UserMailer::class)->moment(new DateTimeImmutable('2026-10-17 04:05:00 UTC'), $user, $locale);
            self::assertStringContainsString('04:05 UTC', $moment, $locale);
        }
    }

    #[Test]
    public function changingItInSettingsChangesTheNextEmail(): void
    {
        $user = $this->registered('kemi@example.com', 'Africa/Lagos');

        $body = $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Europe/London'], $user);
        self::assertSame(['timezone' => 'Europe/London'], $body);
        self::assertSame(['timezone' => 'Europe/Kyiv'], $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Europe/Kiev'], $user));
        $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Europe/London'], $user);
        self::assertSame('Europe/London', $this->call('GET', '/api/auth/me', null, $user)['timezone']);

        $fresh = $this->fresh($user);
        self::service(EntityManagerInterface::class)->wrapInTransaction(static fn () => self::service(PasswordChangeMailer::class)->sendChanged($fresh, new DateTimeImmutable(self::AT), null, null));
        self::assertStringContainsString('14:05 BST', (string) $this->lastMail()->getTextBody());
    }

    #[Test]
    public function anUnknownZoneIsRefusedAndNothingIsSaved(): void
    {
        $user = $this->registered('ade@example.com', 'Africa/Lagos');

        $body = $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Mars/Olympus_Mons'], $user);

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($body['violations']);
        self::assertSame('timezone', $violations[0]['propertyPath']);
        self::assertSame(self::service(TranslatorInterface::class)->trans('validation.timezone_unknown', [], null, 'en'), $violations[0]['message']);
        self::assertSame($violations[0]['message'], $body['detail'] ?? null);
        self::assertSame('Africa/Lagos', $this->fresh($user)->getTimezone());
    }

    /** The device's zone at the sign-up's code, and an older account's from its next request that names one. */
    #[Test]
    public function aZoneComesFromTheDevice(): void
    {
        $this->call('POST', '/api/auth/register', ['email' => 'new@example.com', 'name' => 'New', 'password' => self::PASSWORD]);
        $handle = Type\string()->coerce($this->last()['registration']);
        $code = Regex\first_match((string) $this->lastMail()->getTextBody(), '/\b(\d{6})\b/')[1] ?? '';
        $this->call('POST', '/api/auth/register/verify', ['registration' => $handle, 'code' => $code], zone: 'Africa/Nairobi');
        self::assertSame('Africa/Nairobi', $this->byAddress('new@example.com')->getTimezone());

        $chrome = $this->registered('bengaluru@example.com', null);
        $this->call('GET', '/api/auth/me', null, $chrome, zone: 'Asia/Calcutta');
        self::assertSame('Asia/Kolkata', $this->fresh($chrome)->getTimezone(), "Chrome's legacy name, stored by its current one");

        $older = $this->registered('older@example.com', null);
        $this->call('GET', '/api/auth/me', null, $older, zone: 'Not/A_Zone');
        self::assertNull($this->fresh($older)->getTimezone(), 'a zone that is not one stores nothing');
        $this->call('GET', '/api/auth/me', null, $older, zone: 'America/Sao_Paulo');
        self::assertSame('America/Sao_Paulo', $this->fresh($older)->getTimezone());
        $this->call('GET', '/api/auth/me', null, $older, zone: 'Europe/Paris');
        self::assertSame('America/Sao_Paulo', $this->fresh($older)->getTimezone(), 'only Settings changes one already set');
    }

    #[Test]
    public function aPasswordSignInGivesAnOlderAccountItsZone(): void
    {
        $user = $this->registered('signin@example.com', null);

        $this->call('POST', '/api/auth/login', ['email' => 'signin@example.com', 'password' => self::PASSWORD], zone: 'Africa/Accra');

        self::assertSame(200, $this->client->getResponse()->getStatusCode());
        self::assertSame('Africa/Accra', $this->fresh($user)->getTimezone());
    }

    /** One row per IANA zone, each with its own city, even where several share an offset. */
    #[Test]
    public function theListHasEveryZoneByItsOwnCity(): void
    {
        $user = $this->registered('list@example.com', null);

        $zones = Type\vec(Type\shape(['id' => Type\string(), 'city' => Type\string(), 'country' => Type\string(), 'offset' => Type\string()]))
            ->coerce($this->call('GET', '/api/auth/timezones', null, $user)['timezones']);
        $byId = static fn (string $id): ?array => Iter\first(Vec\filter($zones, static fn (array $zone): bool => $zone['id'] === $id));

        self::assertSame(['id' => 'Africa/Lagos', 'city' => 'Lagos', 'country' => 'Nigeria', 'offset' => '+01:00'], $byId('Africa/Lagos'), 'no CLDR city: IANA’s');
        self::assertSame('Kinshasa', $byId('Africa/Kinshasa')['city'] ?? null, 'its own row, though it shares an offset');
        self::assertSame('Mexico City', $byId('America/Mexico_City')['city'] ?? null);
        self::assertSame('+01:00', $byId('Europe/London')['offset'] ?? null, "today's offset, summer time included");
    }

    /** sc-986 and sc-1562: CLDR's city in the reader's language, IANA's spelling beside it, tzdata's links, and CLDR's former name. */
    #[Test]
    public function citiesReadInTheLanguageAndKeepTheirFormerNames(): void
    {
        $user = $this->registered('names@example.com', null);
        $rows = static fn (array $list): array => Type\vec(Type\shape([
            'id' => Type\string(),
            'city' => Type\string(),
            'ianaCity' => Type\string(),
            'aliases' => Type\vec(Type\string()),
            'formerName' => Type\nullable(Type\string()),
        ], true))->coerce($list['timezones']);
        $fr = $rows($this->call('GET', '/api/auth/timezones', null, $user, language: 'fr'));
        $en = $rows($this->call('GET', '/api/auth/timezones', null, $user, language: 'en'));
        $row = static fn (array $zones, string $id): array => Iter\first(Vec\filter($zones, static fn (array $zone): bool => $zone['id'] === $id)) ?? [];

        self::assertSame(['Londres', 'London'], [$row($fr, 'Europe/London')['city'] ?? null, $row($fr, 'Europe/London')['ianaCity'] ?? null]);
        self::assertSame('Saint-Jean de Terre-Neuve', $row($fr, 'America/St_Johns')['city'] ?? null);
        self::assertSame('St. John’s', $row($en, 'America/St_Johns')['city'] ?? null, 'CLDR’s English, not IANA’s St Johns');
        self::assertSame('Lagos', $row($fr, 'Africa/Lagos')['city'] ?? null, 'no CLDR city: IANA’s');
        self::assertContains('Calcutta', $row($en, 'Asia/Kolkata')['aliases'] ?? []);
        self::assertSame('Calcutta', $row($en, 'Asia/Kolkata')['formerName'] ?? null);
        self::assertSame('Saigon', $row($en, 'Asia/Ho_Chi_Minh')['formerName'] ?? null);
        self::assertSame('Kiev', $row($en, 'Europe/Kyiv')['formerName'] ?? null);
        $buenosAires = $row($en, 'America/Argentina/Buenos_Aires');
        self::assertSame([], $buenosAires['aliases'] ?? null, 'a link with the row’s own city is never an alias');
        self::assertArrayHasKey('formerName', $buenosAires);
        self::assertNull($buenosAires['formerName'], 'nor a former name');

        $links = [
            'Europe/Kyiv' => ['Zaporozhye', 'Uzhgorod'],
            'America/Sao_Paulo' => ['East'],
            'America/New_York' => ['Eastern'],
            'America/Toronto' => ['Eastern'],
            'Europe/London' => ['GB'],
        ];

        foreach ($links as $id => $names) {
            foreach ($names as $name) {
                self::assertContains($name, $row($en, $id)['aliases'] ?? [], "{$name} still finds {$id}");
                self::assertNotSame($name, $row($en, $id)['formerName'] ?? null, "{$name} is a link, not a name {$id} once had");
            }
        }

        self::assertSame(['timezone' => 'Asia/Kolkata'], $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Asia/Calcutta'], $user), 'returned as the current id');
        self::assertSame('Asia/Kolkata', $this->fresh($user)->getTimezone(), 'only the current IANA id is ever stored');
        self::assertSame(['timezone' => 'Europe/Kyiv'], $this->call('PUT', '/api/auth/timezone', ['timezone' => 'Europe/Zaporozhye'], $user), 'a merged zone is returned as the zone it joined');
        self::assertSame('Europe/Kyiv', $this->fresh($user)->getTimezone());
    }

    /** sc-122966: Soirely's Portuguese is European, so a zone's city and country are CLDR's pt_PT, else pt's. */
    #[Test]
    public function portugueseCitiesAndCountriesAreEuropean(): void
    {
        $user = $this->registered('pt-pt@example.com', null);
        $zones = Type\vec(Type\shape([
            'id' => Type\string(),
            'city' => Type\string(),
            'ianaCity' => Type\string(),
            'aliases' => Type\vec(Type\string()),
            'formerName' => Type\nullable(Type\string()),
            'country' => Type\string(),
        ], true))->coerce($this->call('GET', '/api/auth/timezones', null, $user, language: 'pt')['timezones']);
        $row = static fn (string $id): array => Iter\first(Vec\filter($zones, static fn (array $zone): bool => $zone['id'] === $id)) ?? [];
        $cities = [
            'Europe/Amsterdam' => 'Amesterdão',
            'America/New_York' => 'Nova Iorque',
            'Europe/Madrid' => 'Madrid',
            'Asia/Tehran' => 'Teerão',
            'Europe/Moscow' => 'Moscovo',
            'Europe/Monaco' => 'Mónaco',
            'Asia/Bahrain' => 'Barém',
            'Indian/Mauritius' => 'Maurícia',
            'Asia/Qatar' => 'Catar',
            'America/Mexico_City' => 'Cidade do México',
            'Europe/Lisbon' => 'Lisboa',
            'Africa/Lagos' => 'Lagos',
        ];

        foreach ($cities as $id => $city) {
            self::assertSame($city, $row($id)['city'] ?? null, $id);
        }

        self::assertSame('Irão', $row('Asia/Tehran')['country'] ?? null);
        $newYork = $row('America/New_York');
        self::assertSame('New York', $newYork['ianaCity'] ?? null, 'the English city still finds it');
        self::assertNotContains('Nova York', [$newYork['city'] ?? null, $newYork['formerName'] ?? null, ...$newYork['aliases'] ?? []], 'pt’s spelling is no search term');
    }

    private function moment(User $user, string $locale): string
    {
        return self::service(UserMailer::class)->moment(new DateTimeImmutable(self::AT), $user, $locale);
    }

    private function registered(string $address, ?string $zone): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Someone', self::PASSWORD)->user;
        $user->setTimezone($zone);
        self::onboard($user);

        return $user;
    }

    private function fresh(User $user): User
    {
        self::em()->clear();

        return Type\instance_of(User::class)->coerce(self::em()->find(User::class, $user->getId()));
    }

    private function byAddress(string $address): User
    {
        self::em()->clear();

        return Type\instance_of(User::class)->coerce(self::service(UserRepository::class)->findOneByPrimaryEmailAddress($address));
    }

    private function lastMail(): Email
    {
        return Type\instance_of(Email::class)->coerce(Iter\last(self::getMailerMessages()));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function call(string $method, string $path, ?array $body = null, ?User $as = null, ?string $zone = null, string $language = 'en'): array
    {
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => null === $as ? '' : 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($as),
            'HTTP_X_TIMEZONE' => $zone ?? '',
            'HTTP_ACCEPT_LANGUAGE' => $language,
        ], content: Json\encode($body ?? new stdClass()));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }
}
