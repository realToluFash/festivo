<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Pricing\FoundingOffer;
use App\Domain\Billing\Pricing\PublicPrices;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Billing\Tax\PricesWithTax;
use App\Enum\CataloguePart;
use App\Http\Access\SignupAvailability;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RefusingRateLimiterFactory;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Cache\CacheItemPoolInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\RateLimiter\RateLimiterFactory;

/** sc-131639: anybody, signed out, reads what the plans cost in the country they chose, as Compare plans shows an owner billed there with no tax ID. */
final class PublicPricingTest extends ApiTestCase
{
    use ClockSensitiveTrait;

    /** @var list<string> each country Paddle was asked to preview tax for */
    private array $previewed = [];

    private bool $paddleFails = false;

    private bool $paddleHangs = false;

    /** @var list<int> */
    private array $missingTotals = [];

    /** @var list<mixed> the seconds each preview was given */
    private array $budgets = [];

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->client->disableReboot();
        self::getContainer()->set(FoundingOffer::class, new FoundingOffer('2027-05-16'));
        Type\instance_of(CacheItemPoolInterface::class)->coerce(self::getContainer()->get('cache.tax_previews'))->clear();
        $http = new MockHttpClient(function (string $method, string $url, array $options): MockResponse {
            self::assertSame('POST /transactions/preview', $method . ' ' . Str\strip_prefix($url, 'https://paddle.test'));
            $body = Type\shape([
                'address' => Type\shape(['country_code' => Type\string()]),
                'items' => Type\vec(Type\shape(['price' => Type\shape(['unit_price' => Type\shape(['amount' => Type\numeric_string()], true)], true)], true)),
            ], true)->coerce(Json\decode(Type\string()->coerce($options['body'] ?? '')));
            $this->previewed[] = $body['address']['country_code'];
            $this->budgets[] = $options['max_duration'] ?? null;

            if ($this->paddleHangs) {
                // An empty chunk is MockResponse's idle timeout: Paddle accepted the call and never answered.
                return new MockResponse(['']);
            }

            if ($this->paddleFails) {
                return new MockResponse('', ['http_code' => 503]);
            }

            // 20% tax on each price, as one line each.
            return new MockResponse(Json\encode(['data' => ['details' => ['line_items' => Vec\map(
                $body['items'],
                function (array $item): array {
                    $amount = (int) $item['price']['unit_price']['amount'];

                    return Iter\contains($this->missingTotals, $amount)
                        ? ['totals' => []]
                        : ['totals' => ['total' => (string) Math\div($amount * 120, 100)]];
                },
            )]]]));
        });
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));
    }

    #[Test]
    public function tierPricesIncludeTheTaxQuotedForTheChosenCountry(): void
    {
        $nigeria = $this->pricing('NG');
        self::assertSame(['month' => 3000, 'year' => 30000], $nigeria['plans'][1]['price']);
        self::assertSame(['month' => 7800, 'year' => 78000], $nigeria['plans'][2]['price']);

        $this->paddleFails = true;
        $brazil = $this->pricing('BR');
        self::assertSame(['name' => 'sales_tax', 'shown' => 'plus'], $brazil['tax']);
        self::assertSame(['month' => 3400, 'year' => 34000], $brazil['plans'][1]['price']);
        self::assertSame(['month' => 8900, 'year' => 89000], $brazil['plans'][2]['price']);
    }

    #[Test]
    public function inTheUnitedKingdomEnterpriseShowsWithVatAndTheFoundingOfferAt60PercentOfIt(): void
    {
        $gb = $this->pricing('GB');

        self::assertSame(['GB', true, 'GBP', ['name' => 'vat', 'shown' => 'included']], [$gb['country'], $gb['sold'], $gb['currency'], $gb['tax']]);
        self::assertSame(['discountBasisPoints' => 4000, 'months' => 12, 'lastStart' => '2027-05-16'], $gb['offer']);
        self::assertSame(['free', 'solo', 'agency', 'enterprise'], Vec\map($gb['plans'], static fn (array $plan): mixed => $plan['plan']));
        self::assertSame(['month' => 0, 'year' => 0], $gb['plans'][0]['price']);
        self::assertNull($gb['plans'][0]['foundingPrice']);
        self::assertSame(['month' => 4680, 'year' => 46800], $gb['plans'][1]['price']);
        self::assertSame(['month' => 11880, 'year' => 118800], $gb['plans'][2]['price']);
        self::assertNull($gb['plans'][1]['foundingPrice']);
        self::assertNull($gb['plans'][2]['foundingPrice']);
        self::assertSame(['month' => 23880, 'year' => 238800], $gb['plans'][3]['price']);
        self::assertSame(['month' => 14328, 'year' => 143280], $gb['plans'][3]['foundingPrice']);
        self::assertSame([100, 10000, 10000, 10000], Vec\map($gb['plans'], static fn (array $plan): mixed => $plan['limits']['peoplePerEvent']));
        self::assertNull($gb['plans'][3]['limits']['liveEvents']);
        self::assertNull($gb['plans'][3]['limits']['teamSeats']);
        self::assertSame(['liveEvents', 'peoplePerEvent', 'teamSeats', 'email', 'assistantDrafts', 'storageBytes', 'credits'], Vec\keys(Type\dict(Type\string(), Type\mixed())->coerce($gb['plans'][3]['limits'])));
    }

    #[Test]
    public function inTheUnitedStatesThePriceIsBeforeSalesTaxAndTheProviderIsNotAsked(): void
    {
        $us = $this->pricing('US');

        self::assertSame(['USD', ['name' => 'sales_tax', 'shown' => 'plus']], [$us['currency'], $us['tax']]);
        self::assertSame(['month' => 24900, 'year' => 249000], $us['plans'][3]['price']);
        self::assertSame(['month' => 14940, 'year' => 149400], $us['plans'][3]['foundingPrice']);
        self::assertSame([], $this->previewed);
    }

    #[Test]
    public function theFoundingOfferShowsInEveryCountrySoldInItsCurrency(): void
    {
        $founding = [];
        foreach (['IE', 'NG', 'KE'] as $country) {
            $pricing = $this->pricing($country);
            $price = Type\shape(['month' => Type\int(), 'year' => Type\int()])->coerce($pricing['plans'][3]['price']);
            $founding[$country] = [$pricing['sold'], $pricing['currency'], null !== $pricing['offer'], $pricing['plans'][3]['foundingPrice'] === ['month' => (int) Math\round($price['month'] * 0.6), 'year' => (int) Math\round($price['year'] * 0.6)]];
        }

        self::assertSame([
            'IE' => [true, 'EUR', true, true],
            'NG' => [true, 'USD', true, true],
            'KE' => [true, 'USD', true, true],
        ], $founding, 'Enterprise less 40%, to the minor unit, in the country\'s currency');
    }

    #[Test]
    public function iraqAndCubaAreNotSoldAndHaveNoFoundingOffer(): void
    {
        foreach (['IQ', 'CU'] as $country) {
            $pricing = $this->pricing($country);

            self::assertSame([false, null, null, null], [$pricing['sold'], $pricing['offer'], $pricing['plans'][0]['price'], $pricing['plans'][3]['foundingPrice']], $country);
        }
    }

    #[Test]
    public function whereThePlansAreNotSoldNoPriceShowsButTheRowsDo(): void
    {
        $ru = $this->pricing('RU');

        self::assertSame([false, null, null, null], [$ru['sold'], $ru['offer'], $ru['plans'][0]['price'], $ru['plans'][3]['price']]);
        self::assertNotSame([], $ru['plans'][3]['features']);
        self::assertSame([], $this->previewed);
    }

    #[Test]
    public function whenTheProviderCannotSayTheTaxThePriceIsBeforeItAndSaysSo(): void
    {
        $this->paddleFails = true;
        $gb = $this->pricing('GB');

        self::assertSame(['name' => 'vat', 'shown' => 'plus'], $gb['tax']);
        self::assertSame(['month' => 3900, 'year' => 39000], $gb['plans'][1]['price']);
        self::assertNull($gb['plans'][3]['price']);
        self::assertNull($gb['plans'][3]['foundingPrice']);
    }

    #[Test]
    public function whenTheProviderDoesNotAnswerThePriceIsBeforeTaxWellInsideThePagesTenSeconds(): void
    {
        $this->paddleHangs = true;
        $gb = $this->pricing('GB');

        self::assertSame(['name' => 'vat', 'shown' => 'plus'], $gb['tax']);
        self::assertNull($gb['plans'][3]['price']);
        self::assertSame([3.0], $this->budgets);
    }

    #[Test]
    #[TestWith([19900, ['month' => null, 'year' => 238800], ['month' => 14328, 'year' => 143280]])]
    #[TestWith([119400, ['month' => 23880, 'year' => 238800], ['month' => 14328, 'year' => null]])]
    public function anUnavailableTotalDropsOnlyThatPrice(int $missing, array $standard, array $introductory): void
    {
        $this->missingTotals = [$missing];
        $gb = $this->pricing('GB');

        self::assertSame(['name' => 'vat', 'shown' => 'included'], $gb['tax']);
        self::assertSame(['month' => 4680, 'year' => 46800], $gb['plans'][1]['price']);
        self::assertSame($standard, $gb['plans'][3]['price']);
        self::assertSame($introductory, $gb['plans'][3]['foundingPrice']);
    }

    #[Test]
    public function aFailedPreviewIsAskedAgainAfterAMinuteNotByEveryVisitor(): void
    {
        $clock = self::service(ClockInterface::class);
        $this->useOffer(new FoundingOffer('2027-05-16'), new ArrayAdapter(3600, false, clock: $clock));

        $this->paddleFails = true;
        $this->pricing('GB');
        $this->paddleFails = false;
        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:59Z'));
        self::assertSame(['name' => 'vat', 'shown' => 'plus'], $this->pricing('GB')['tax']);
        self::assertSame(['GB'], $this->previewed);

        self::mockTime(new DateTimeImmutable('2027-01-31T09:01:01Z'));
        self::assertSame(['name' => 'vat', 'shown' => 'included'], $this->pricing('GB')['tax']);
        self::assertSame(['GB', 'GB'], $this->previewed);
    }

    #[Test]
    public function aSpentPricingBudgetBlocksPreviewsAndLeavesTheOfferAvailable(): void
    {
        self::getContainer()->set('limiter.pricing', new RefusingRateLimiterFactory(new DateTimeImmutable('2099-10-26 14:34:10 UTC')));
        $this->client->request('GET', '/api/pricing?country=GB');

        self::assertResponseStatusCodeSame(429);
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));

        $this->client->request('GET', '/api/pricing/offer?country=GB');

        self::assertResponseIsSuccessful();
        self::assertSame([
            'offer' => ['discountBasisPoints' => 4000, 'months' => 12, 'lastStart' => '2027-05-16'],
        ], Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame([], $this->previewed);
    }

    #[Test]
    public function oneNetworkHasSixtyAtOnce(): void
    {
        $limiter = self::serviceById('limiter.pricing', RateLimiterFactory::class)->create('one-network');
        $accepted = 0;

        while ($limiter->consume()->isAccepted() && $accepted < 500) {
            ++$accepted;
        }

        self::assertSame(60, $accepted);
    }

    #[Test]
    public function theProviderIsAskedOnceACountryForAVersionAndANewVersionShowsOnTheNextLoad(): void
    {
        $this->pricing('IN');
        $in = $this->pricing('IN');

        self::assertSame(['IN'], $this->previewed);
        self::assertSame(['USD', ['month' => 29880, 'year' => 298800]], [$in['currency'], $in['plans'][3]['price']]);

        $this->publish('dearer', ['prices' => ['USD' => ['month' => 29900, 'year' => 299000], 'EUR' => ['month' => 27900, 'year' => 279000], 'GBP' => ['month' => 23900, 'year' => 239000]]]);

        self::assertSame(['month' => 35880, 'year' => 358800], $this->pricing('IN')['plans'][3]['price']);
        self::assertSame(['IN', 'IN'], $this->previewed);
    }

    #[Test]
    public function aWithheldListPriceNeverReachesAVisitorAndTheOfferStillShows(): void
    {
        $this->publish('price hidden', ['list_price_published' => false]);
        $gb = $this->pricing('GB');

        self::assertSame([null, null], [$gb['plans'][3]['price'], $gb['plans'][3]['foundingPrice']]);
        self::assertSame(['month' => 0, 'year' => 0], $gb['plans'][0]['price']);
        self::assertNotNull($gb['offer']);
    }

    #[Test]
    #[TestWith(['2027-05-16', '2027-05-17'])]
    #[TestWith(['2027-04-15', '2027-04-16'])]
    public function theOfferExpiresAtMidnightUtcAfterTheCutoff(string $cutoff, string $nextDay): void
    {
        if ('2027-04-15' === $cutoff) {
            $this->useOffer(new FoundingOffer($cutoff));
        }

        self::mockTime(new DateTimeImmutable($cutoff . 'T23:59:59Z'));
        $gb = $this->pricing('GB');
        $this->client->request('GET', '/api/pricing/offer?country=GB');
        self::assertResponseIsSuccessful();
        self::assertSame(['offer' => $gb['offer']], Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame(['discountBasisPoints' => 4000, 'months' => 12, 'lastStart' => $cutoff], $gb['offer']);

        self::mockTime(new DateTimeImmutable($nextDay . 'T00:00:00Z'));
        $gb = $this->pricing('GB');

        self::assertSame([null, null], [$gb['offer'], $gb['plans'][3]['foundingPrice']]);
        self::assertSame(['month' => 23880, 'year' => 238800], $gb['plans'][3]['price']);
        self::assertNull($this->pricing('US')['offer']);
    }

    #[Test]
    public function withoutAConfiguredCutoffOnlyTheStandardPriceIsPublished(): void
    {
        $this->useOffer(new FoundingOffer(''));
        $gb = $this->pricing('GB');

        self::assertNull($gb['offer']);
        self::assertSame(['month' => 23880, 'year' => 238800], $gb['plans'][3]['price']);
    }

    #[Test]
    public function previewHoldsTheOfferAndPublicationOfEurPrices(): void
    {
        $this->useOffer(new FoundingOffer('2027-05-16'), preview: true, eur: false);

        $gb = $this->pricing('GB');
        self::assertNull($gb['offer']);
        self::assertNotNull($gb['plans'][1]['price']);

        $ie = $this->pricing('IE');
        self::assertNull($ie['offer']);
        self::assertSame([null, null, null, null], Vec\map($ie['plans'], static fn (array $plan): mixed => $plan['price']));
        self::assertSame([100, 10000, 10000, 10000], Vec\map($ie['plans'], static fn (array $plan): mixed => $plan['limits']['peoplePerEvent']));
        self::assertSame(['GB'], $this->previewed);
    }

    private function useOffer(FoundingOffer $offer, ?ArrayAdapter $cache = null, bool $preview = false, bool $eur = true): void
    {
        self::getContainer()->set(PublicPrices::class, new PublicPrices(
            self::service(Catalogue::class),
            self::service(CountryTable::class),
            self::service(PricesWithTax::class),
            $cache ?? new ArrayAdapter(),
            self::service(ClockInterface::class),
            $offer,
            new SignupAvailability($preview),
            $eur,
        ));
    }

    #[Test]
    public function aCodeThatIsNoCountryIsRefused(): void
    {
        foreach (['XX', 'gb', ''] as $code) {
            $this->client->request('GET', '/api/pricing?country=' . $code);
            self::assertResponseStatusCodeSame(400, $code);
        }

        $this->client->request('GET', '/api/pricing');
        self::assertResponseStatusCodeSame(422);
    }

    /** @return array{country: string, sold: bool, currency: string, tax: mixed, offer: mixed, plans: list<array<string, mixed>>, ...} */
    private function pricing(string $country): array
    {
        $this->client->request('GET', '/api/pricing?country=' . $country);
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\shape([
            'country' => Type\string(),
            'sold' => Type\bool(),
            'currency' => Type\string(),
            'tax' => Type\mixed(),
            'offer' => Type\mixed(),
            'plans' => Type\vec(Type\dict(Type\string(), Type\mixed())),
        ], true));
    }

    /** @param array<string, mixed> $enterprise */
    private function publish(string $name, array $enterprise): void
    {
        $terms = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-16 country tier prices')?->getTerms() ?? self::fail('The tier-price version is missing.');
        $terms['enterprise'] = [...Type\dict(Type\string(), Type\mixed())->coerce($terms['enterprise']), ...$enterprise];
        self::service(CatalogueKeeper::class)->publish(CataloguePart::Plans, $name, $terms, 'For this test', 'Ada at Soirely');
    }
}
