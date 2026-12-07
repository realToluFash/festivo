<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Plan;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class MarginAfterPaymentsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(PlanChanger::class)->change($organisation, Plan::Enterprise, 'Ada at Soirely', 'A test moves the plan.');
        self::em()->flush();
    }

    #[Test]
    public function itIsAbsentUntilAPaymentIsMarkedPaidAndGoesAgainWhenTheLastIsUnmarked(): void
    {
        $quote = $this->florist('1000');
        $payment = $this->payment($quote, '1000');
        self::assertNull($this->margin()['afterPayments']);

        $this->paid($payment);
        self::assertNotNull($this->margin()['afterPayments']);

        $this->as('DELETE', $this->budget() . '/payments/' . $payment . '/paid');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->margin()['afterPayments']);
    }

    #[Test]
    public function paidAboveTheQuoteTakesTheOverrunOutOfTheMargin(): void
    {
        $this->paid($this->payment($this->florist('1000'), '1200'));

        self::assertSame([['50.00', '50.00'], ['4.0', '4.0']], self::headline($this->margin()));
        self::assertSame([['Bloom & Co', 'flowers', '1000.00', '1200.00', '1200.00', '1000.00', '200.00', false]], self::rows($this->margin()));
    }

    #[Test]
    public function aDepositWithNothingElseScheduledIsCountedAtTheQuoteAndSaysSo(): void
    {
        $this->paid($this->payment($this->florist('1000'), '300'));

        self::assertSame([['250.00', '250.00'], ['20.0', '20.0']], self::headline($this->margin()));
        self::assertSame([['Bloom & Co', 'flowers', '1000.00', '300.00', '1000.00', '1000.00', null, true]], self::rows($this->margin()));
    }

    #[Test]
    public function paidBelowTheQuoteCountsTheQuoteUntilItIsRevisedDown(): void
    {
        $quote = $this->florist('1000');
        $this->paid($this->payment($quote, '900'));
        self::assertSame([['250.00', '250.00'], ['20.0', '20.0']], self::headline($this->margin()));

        $this->as('POST', $this->budget() . '/quotes/' . $quote . '/revisions', ['amount' => '900', 'currency' => 'GBP', 'quotedOn' => '2027-02-25']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([['350.00', '350.00'], ['28.0', '28.0']], self::headline($this->margin()));
        self::assertSame([['Bloom & Co', 'flowers', '900.00', '900.00', '900.00', '1000.00', '-100.00', false]], self::rows($this->margin()));
    }

    #[Test]
    public function anOverrunPastTheMarginReadsBelowZero(): void
    {
        $this->paid($this->payment($this->florist('1000'), '1400'));

        self::assertSame([['-150.00', '-150.00'], ['-12.0', '-12.0']], self::headline($this->margin()));
    }

    #[Test]
    public function whatIsScheduledButUnpaidCountsAndACancelledPaymentDoesNot(): void
    {
        $quote = $this->florist('1000');
        $this->as('POST', $this->budget() . '/quotes/' . $quote . '/revisions', ['amount' => '1100', 'currency' => 'GBP', 'quotedOn' => '2027-02-25']);
        $this->paid($this->payment($quote, '300', 'Deposit'));
        $this->payment($quote, '800', 'Balance');
        $extra = $this->payment($quote, '500', 'Extras');
        $this->as('POST', $this->budget() . '/payments/' . $extra . '/cancellation', ['reason' => 'Not needed']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([['150.00', '150.00'], ['12.0', '12.0']], self::headline($this->margin()));
    }

    #[Test]
    public function aQuoteOverPerHeadLinesDiffersAtTheSettledEndAndBothEndsMoveByTheSameAmount(): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Ada and Obi"]', 'id' => $this->eventId]);
        $this->as('POST', '/api/events/' . $this->eventId . '/make-live');
        $this->answer($this->guest('Ada Obi', ['Tunde Obi']));
        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $this->guest('Grace Hall') . '/invitation', ['how' => 'inPerson']);
        $dinner = $this->line(['label' => 'Dinner', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '90', 'currency' => 'GBP']);
        $this->as('PUT', $this->budget() . '/markup', ['markup' => '20']);
        $quote = $this->quote($this->vendor('Savour Kitchen', 'catering'), '200', [$dinner]);
        $this->paid($this->payment($quote, '200'));
        $margin = $this->margin();

        self::assertSame(['36.00', '54.00'], Vec\values(Type\shape(['margin' => Type\shape(['confirmed' => Type\string(), 'potential' => Type\string()])], true)->coerce($margin['total'] ?? null)['margin']));
        self::assertSame([['16.00', '34.00'], ['7.4', '10.5']], self::headline($margin));
        self::assertSame('20.00', self::rows($margin)[0][6]);
    }

    #[Test]
    public function aQuoteAcrossCategoriesOrOverNoLineIsARowOfItsOwnAfterTheCategoriesAndANoLineQuoteTookAllItCost(): void
    {
        $this->paid($this->payment($this->florist('1000'), '1000'));
        $glow = $this->quote($this->vendor('Glow Lighting', 'other'), '300', []);
        $this->payment($glow, '300');

        self::assertSame([
            ['Bloom & Co', 'flowers', '1000.00', '1000.00', '1000.00', '1000.00', null, false],
            ['Glow Lighting', null, '300.00', '300.00', '300.00', null, '300.00', false],
        ], self::rows($this->margin()));
        self::assertSame([['-50.00', '-50.00'], ['-4.0', '-4.0']], self::headline($this->margin()));
    }

    #[Test]
    public function aQuoteOverALineNotPricedYetHasNoDifferenceAndStillCountsAtWhatItCost(): void
    {
        $arch = $this->line(['label' => 'Arch', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '400', 'currency' => 'GBP']);
        $tables = $this->line(['label' => 'Table flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '0', 'currency' => 'GBP']);
        $this->as('PUT', $this->budget() . '/markup', ['markup' => '25']);
        $this->paid($this->payment($this->quote($this->vendor('Bloom & Co', 'flowers'), '1000', [$arch, $tables]), '600'));
        $margin = $this->margin();

        self::assertSame([['Bloom & Co', 'flowers', '1000.00', '600.00', '1000.00', '400.00', null, true]], self::rows($margin));
        self::assertSame([1], Vec\map(Type\shape(['quotes' => Type\vec(Type\shape(['notPriced' => Type\int()], true))], true)->coerce($margin['afterPayments'] ?? null)['quotes'], static fn (array $quote): int => $quote['notPriced']));
        self::assertSame([['-500.00', '-500.00'], ['-100.0', '-100.0']], self::headline($margin));
    }

    #[Test]
    public function aPaymentChangeReachesTheMarginTopicAndTheQuotesTopicCarriesNoMargin(): void
    {
        $payment = $this->payment($this->florist('1000'), '1200');
        $hub = self::service(RecordingHub::class);
        $this->paid($payment);

        $update = $hub->lastOn('events/' . $this->eventId . '/budget/margin') ?? self::fail('nothing published');
        self::assertTrue($update->isPrivate());
        self::assertSame([['50.00', '50.00'], ['4.0', '4.0']], self::headline(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($update->getData()))));

        $quotes = $hub->lastOn('events/' . $this->eventId . '/budget/quotes') ?? self::fail('nothing published');
        self::assertFalse(Str\contains($quotes->getData(), 'afterPayments'));
        self::assertFalse(Str\contains($quotes->getData(), '"margin"'));
    }

    /** @return array{list<string>, list<?string>} */
    private static function headline(array $margin): array
    {
        $after = Type\shape([
            'margin' => Type\shape(['confirmed' => Type\string(), 'potential' => Type\string()]),
            'share' => Type\shape(['confirmed' => Type\nullable(Type\string()), 'potential' => Type\nullable(Type\string())]),
        ], true)->coerce($margin['afterPayments'] ?? null);

        return [[$after['margin']['confirmed'], $after['margin']['potential']], [$after['share']['confirmed'], $after['share']['potential']]];
    }

    /** @return list<list<mixed>> */
    private static function rows(array $margin): array
    {
        $quotes = Type\shape(['quotes' => Type\vec(Type\shape([
            'vendor' => Type\shape(['name' => Type\string()], true),
            'category' => Type\nullable(Type\string()),
            'quoted' => Type\string(),
            'scheduled' => Type\string(),
            'cost' => Type\string(),
            'planned' => Type\nullable(Type\string()),
            'difference' => Type\nullable(Type\string()),
            'countedAtQuote' => Type\bool(),
        ], true))], true)->coerce($margin['afterPayments'] ?? null)['quotes'];

        return Vec\map($quotes, static fn (array $quote): array => [$quote['vendor']['name'], $quote['category'], $quote['quoted'], $quote['scheduled'], $quote['cost'], $quote['planned'], $quote['difference'], $quote['countedAtQuote']]);
    }

    private function florist(string $quoted): string
    {
        $arch = $this->line(['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '1000', 'currency' => 'GBP']);
        $this->as('PUT', $this->budget() . '/markup', ['markup' => '25']);

        return $this->quote($this->vendor('Bloom & Co', 'flowers'), $quoted, [$arch]);
    }

    private function margin(): array
    {
        $margin = $this->as('GET', $this->budget() . '/margin');
        self::assertSame(200, $this->statusCode(), Json\encode($margin));

        return $margin;
    }

    /** @param array<string, string> $body */
    private function line(array $body): string
    {
        $answer = $this->as('POST', $this->budget() . '/lines', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['line' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['line']['id'];
    }

    private function vendor(string $name, string $category): string
    {
        $answer = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/vendors', ['name' => $name, 'category' => $category]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['id' => Type\string()], true)->coerce($answer['vendor'] ?? null)['id'];
    }

    /** @param list<string> $lineIds */
    private function quote(string $vendorId, string $amount, array $lineIds): string
    {
        $answer = $this->as('POST', $this->budget() . '/quotes', ['vendorId' => $vendorId, 'covers' => 'Everything agreed', 'amount' => $amount, 'currency' => 'GBP', 'quotedOn' => '2027-02-20', 'lineIds' => $lineIds]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['quote' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['quote']['id'];
    }

    private function payment(string $quoteId, string $amount, string $description = 'Deposit'): string
    {
        $answer = $this->as('POST', $this->budget() . '/quotes/' . $quoteId . '/payments', ['description' => $description, 'amount' => $amount, 'currency' => 'GBP', 'dueOn' => '2027-03-10']);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));
        $payments = Type\shape(['quote' => Type\shape(['payments' => Type\vec(Type\shape(['id' => Type\string(), 'description' => Type\string(), 'amount' => Type\string()], true))], true)], true)->coerce($answer)['quote']['payments'];

        return Vec\filter($payments, static fn (array $one): bool => $description === $one['description'])[0]['id'] ?? self::fail('no payment');
    }

    private function paid(string $paymentId): void
    {
        $quotes = Type\shape(['quotes' => Type\vec(Type\shape(['payments' => Type\vec(Type\shape(['id' => Type\string(), 'amount' => Type\string()], true))], true))], true)->coerce($this->as('GET', $this->budget() . '/quotes'));
        $amount = Vec\filter(Vec\flat_map($quotes['quotes'], static fn (array $quote): array => $quote['payments']), static fn (array $one): bool => $paymentId === $one['id'])[0]['amount'] ?? self::fail('no payment');
        $this->as('POST', $this->budget() . '/payments/' . $paymentId . '/paid', ['amount' => $amount, 'currency' => 'GBP', 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param list<string> $companions */
    private function guest(string $name, array $companions = []): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => $name,
            'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function answer(string $guest): void
    {
        $body = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $token = Str\after(Type\string()->coerce($body['url'] ?? null), '/i/') ?? self::fail('no token');
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token, 'answer' => 'coming']));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function newEvent(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Summer wedding',
            'type' => 'wedding',
            'startsAt' => '2027-06-12T14:00',
            'endsAt' => '2027-06-13T01:00',
            'timeZone' => 'Europe/London',
            'currency' => 'GBP',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function budget(): string
    {
        return '/api/events/' . $this->eventId . '/budget';
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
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
}
