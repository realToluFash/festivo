<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Integrations\Ecb\EcbEuroRates;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use Psr\Log\NullLogger;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** sc-147456: the ECB's daily euro reference rates, which weigh a euro or pound refund against the USD 100 line. */
final class EcbEuroRatesTest extends TestCase
{
    private const string URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

    private MockClock $clock;

    /** @var list<MockResponse> the ECB's next answers, in order */
    private array $answers = [];

    private int $asked = 0;

    protected function setUp(): void
    {
        $this->clock = new MockClock('2026-12-11T16:30:00Z');
    }

    #[Test]
    public function itReadsTheDayAndEachRateFromTheEcbsCubes(): void
    {
        $this->answers = [self::published('2026-12-11', 1.0842, 0.8371)];

        $rates = $this->rates()->latest();

        self::assertNotNull($rates);
        self::assertSame('2026-12-11', $rates->day->format('Y-m-d'));
        self::assertSame(10842, $rates->usdCents(10000, 'EUR'));
        self::assertSame(7721, $rates->upTo(10000, 'GBP'), 'USD 100.0013, which reads USD 100.00');
        self::assertNull($rates->usdCents(10000, 'NGN'));
    }

    #[Test]
    public function aReadingIsKeptForAnHour(): void
    {
        $this->answers = [self::published('2026-12-11', 1.0842, 0.8371), self::published('2026-12-12', 1.1, 0.85)];
        $rates = $this->rates();

        $rates->latest();
        $this->clock->sleep(3599);
        self::assertSame('2026-12-11', $rates->latest()?->day->format('Y-m-d'));
        $this->clock->sleep(2);
        self::assertSame('2026-12-12', $rates->latest()?->day->format('Y-m-d'));
        self::assertSame(2, $this->timesAsked());
    }

    #[Test]
    public function aFailedReadAfterAGoodOneLeavesTheLastGoodReadingStandingIn(): void
    {
        $this->answers = [self::published('2026-12-11', 1.0842, 0.8371), new MockResponse('', ['http_code' => 503])];
        $rates = $this->rates();

        $rates->latest();
        $this->clock->sleep(3601);

        $standing = $rates->latest();

        self::assertSame(['2026-12-11', 10842], [$standing?->day->format('Y-m-d'), $standing?->usdCents(10000, 'EUR')]);
        self::assertSame(2, $this->timesAsked());
    }

    #[Test]
    public function aFailedReadWithNoneKeptHasNoRatesAndIsAskedAgainAfterAMinute(): void
    {
        $this->answers = [new MockResponse('<html>Service unavailable</html>'), self::published('2026-12-11', 1.0842, 0.8371)];
        $rates = $this->rates();

        self::assertNull($rates->latest());
        $this->clock->sleep(59);
        self::assertNull($rates->latest());
        self::assertSame(1, $this->timesAsked());
        $this->clock->sleep(2);
        self::assertSame('2026-12-11', $rates->latest()?->day->format('Y-m-d'));
        self::assertSame(2, $this->timesAsked());
    }

    private function timesAsked(): int
    {
        return $this->asked;
    }

    private function rates(): EcbEuroRates
    {
        $http = new MockHttpClient(function (string $method, string $url): MockResponse {
            self::assertSame(['GET', self::URL], [$method, $url]);
            ++$this->asked;

            return \array_shift($this->answers) ?? new MockResponse('', ['error' => 'No more answers scripted.']);
        });

        return new EcbEuroRates($http, new ArrayAdapter(clock: $this->clock), new NullLogger(), self::URL);
    }

    private static function published(string $day, float $usd, float $gbp): MockResponse
    {
        return new MockResponse(Str\format(<<<'XML'
            <?xml version="1.0" encoding="UTF-8"?>
            <gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
                <gesmes:subject>Reference rates</gesmes:subject>
                <gesmes:Sender><gesmes:name>European Central Bank</gesmes:name></gesmes:Sender>
                <Cube>
                    <Cube time="%s">
                        <Cube currency="USD" rate="%s"/>
                        <Cube currency="JPY" rate="163.12"/>
                        <Cube currency="GBP" rate="%s"/>
                    </Cube>
                </Cube>
            </gesmes:Envelope>
            XML, $day, (string) $usd, (string) $gbp));
    }
}
