<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Tests\ApiTestCase;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-148721: a guest's text to a country the unit costs leave out, from its check to its charge. */
final class UnlistedCountryGuestTextTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** Early afternoon across Australia and noon in Tokyo, so no text waits for the morning. */
    private const string NOW = '2026-11-21T03:00:00+00:00';

    private const string AUSTRALIAN = '+61412345678';

    private User $owner;

    private Organisation $organisation;

    private string $accountId;

    private string $eventId;

    private ScriptedSmsPriceList $twilio;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->twilio = self::service(ScriptedSmsPriceList::class);
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->accountId = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$this->organisation->getId()->toRfc4122()]));
        $this->eventId = $this->live();
        self::service(Connection::class)->executeStatement('UPDATE billing_accounts SET credit_balance = 100000 WHERE id = ?', [$this->accountId]);
    }

    #[Test]
    public function textsToAustraliaAndJapanAreCheckedSentAndChargedAtTheSameCredits(): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $this->guest('Yuki Sato', '+819012345678');
        $check = $this->check();

        $this->sent($this->send(['goes' => 'now']));
        $this->at(self::NOW);

        $records = $this->records();
        self::assertSame([['AU', 10], ['JP', 12]], Vec\map($records, static fn (array $one): array => [$one['country'], $one['credits_per_unit']]));
        $charged = Math\sum(Vec\map($records, static fn (array $one): int => $one['credits_taken']));
        self::assertSame($charged, Type\shape(['used' => Type\int()], true)->coerce($check['credits'])['used']);
        self::assertSame(100000 - $charged, $this->balance(), $this->accountFigures());
        self::assertCount(2, self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function sendHoldsAtTheChecksCreditsWhenItsReadTurnsADayOldAndThePriceRisesInTheCountdown(): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $this->check();
        $this->at('2026-11-22T02:59:55+00:00');
        $check = $this->check();
        $this->twilio->prices['AU'] = 126_000;

        $this->sent($this->send(['goes' => 'countdown', 'rates' => $check['rates']]));
        $this->at('2026-11-22T03:00:30+00:00');

        self::assertSame([10], $this->creditsPerUnit());
        self::assertSame(['AU'], $this->twilio->reads, 'the check had already priced it');
    }

    #[Test]
    public function sendNowOnAScheduledMessageHoldsAtTheCreditsItsOwnCheckShowed(): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $this->check();
        $id = $this->sent($this->send(['goes' => 'later', 'at' => '2026-11-25T03:00:00+00:00']));
        $this->at('2026-11-22T02:59:55+00:00');
        $check = $this->as('POST', $this->messages() . '/' . $id . '/check');
        $this->twilio->prices['AU'] = 126_000;

        $this->as('POST', $this->messages() . '/' . $id . '/send-now', ['rates' => $check['rates']]);
        self::assertSame(200, $this->statusCode(), $this->raw());
        $this->at('2026-11-22T03:00:30+00:00');

        self::assertSame([10], $this->creditsPerUnit());
    }

    #[Test]
    public function aLaterMessageIsPricedWhenItGoes(): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $check = $this->check();
        $this->sent($this->send(['goes' => 'later', 'at' => '2026-11-25T03:00:00+00:00', 'rates' => $check['rates']]));
        $this->twilio->prices['AU'] = 126_000;
        $this->at('2026-11-25T03:00:01+00:00');

        self::assertSame([20], $this->creditsPerUnit());
        self::assertSame(['AU', 'AU'], $this->twilio->reads);
    }

    #[Test]
    public function aCountryTheCheckNeverPricedIsPricedWhenItIsHeld(): void
    {
        $this->guest('Emeka Nwosu', '+2348031234567');
        self::assertNull($this->check()['rates']);
        $this->sent($this->send(['goes' => 'countdown']));
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $this->at('2026-11-21T03:00:30+00:00');

        self::assertSame([10], $this->creditsPerUnit(), 'the Nigerian text waits for their morning');
    }

    #[Test]
    public function aPriceListThatStopsAnsweringLeavesTheLastPriceInUse(): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $this->check();
        $this->twilio->down = true;
        $this->at('2026-11-24T03:00:00+00:00');

        $this->sent($this->send(['goes' => 'now']));
        $this->at('2026-11-24T03:00:00+00:00');

        self::assertSame([10], $this->creditsPerUnit());
    }

    #[Test]
    #[TestWith(['+5351234567', 'not_sent', 'no_country_price'])]
    #[TestWith(['+3546112345', 'bounced', 'no_reason_given'])]
    public function aTextWithNoPriceIsNeverSentHeldOrCountedAndSaysWhy(string $number, string $state, string $reason): void
    {
        $this->guest('Ada Obi', self::AUSTRALIAN);
        $without = $this->check();
        $this->guest('Yoel Cruz', $number);
        $check = $this->check();

        self::assertSame([1, $without['credits'], 0], [$check['toldByTexts'], $check['credits'], $check['textsHeld']], 'neither reached, nor in the credits, nor short of them');

        $id = $this->sent($this->send(['goes' => 'now', 'rates' => $check['rates']]));
        $this->at(self::NOW);
        $this->at('2026-11-23T12:00:00+00:00');

        $message = Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', $this->messages() . '/' . $id)['message'] ?? null);
        $told = Vec\filter(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($message['deliveries']), static fn (array $one): bool => 'Yoel Cruz' === $one['name']);
        self::assertSame([$state, $reason, null], [$told[0]['state'] ?? null, $told[0]['reason'] ?? null, $told[0]['held'] ?? null], Json\encode($told));
        self::assertSame([self::AUSTRALIAN], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
        self::assertSame([10], $this->creditsPerUnit());
        self::assertSame(0, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT credits_held FROM billing_accounts WHERE id = ?', [$this->accountId])));
    }

    /** @return array<string, mixed> */
    private function check(): array
    {
        $check = $this->as('POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(200, $this->statusCode(), $this->raw());

        return $check;
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function send(array $body): array
    {
        return $this->as('POST', $this->messages(), ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']] + $body);
    }

    /** @param array<string, mixed> $answer */
    private function sent(array $answer): string
    {
        self::assertSame(202, $this->statusCode(), $this->raw());

        return Type\string()->coerce($answer['id'] ?? null);
    }

    /** @return list<array{country: string, credits_per_unit: int, credits_taken: int}> */
    private function records(): array
    {
        return Type\vec(Type\shape(['country' => Type\string(), 'credits_per_unit' => Type\int(), 'credits_taken' => Type\int()]))->coerce(
            self::service(Connection::class)->fetchAllAssociative("SELECT country, credits_per_unit, credits_taken FROM usage_records WHERE kind = 'sms' ORDER BY country"),
        );
    }

    /** @return list<int> */
    private function creditsPerUnit(): array
    {
        return Vec\map($this->records(), static fn (array $one): int => $one['credits_per_unit']);
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = ?', [$this->accountId]));
    }

    /** Tells a charge that missed the balance from a read of another account's row. */
    private function accountFigures(): string
    {
        $connection = self::service(Connection::class);

        return Str\format(
            'billing_accounts holds %d rows; the organisation\'s own balance is %d; its credit ledger lines add up to %d.',
            Type\int()->coerce($connection->fetchOne('SELECT count(*) FROM billing_accounts')),
            $this->balance(),
            Type\int()->coerce($connection->fetchOne('SELECT COALESCE(SUM(credits), 0) FROM credit_ledger_entries WHERE billing_account_id = ?', [$this->accountId])),
        );
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::em()->clear();
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    private function guest(string $name, string $mobile): void
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => null, 'companions' => []]);
        self::assertSame(201, $this->statusCode(), $this->raw());
        $guest = self::em()->find(Guest::class, Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id']) ?? self::fail('no guest');
        $guest->setMobile($mobile);
        self::em()->flush();
        self::em()->clear();
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
    }

    private function live(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), $this->raw());

        return $id;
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
        ], content: null === $body ? null : Json\encode($body));

        return '' === $this->raw() ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($this->raw()));
    }

    private function raw(): string
    {
        return (string) $this->client->getResponse()->getContent();
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
