<?php

declare(strict_types=1);

namespace App\Integrations\Ecb;

use App\Domain\Billing\Refund\Interfaces\EuroRatesInterface;
use App\Domain\Billing\Refund\Model\EuroRates;
use DateTimeImmutable;
use Psl\Type;
use Psr\Log\LoggerInterface;
use RuntimeException;
use SimpleXMLElement;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Throwable;

/** The ECB publishes once a working day, around 16:00 CET (eurofxref-daily.xml). Read at most hourly; the last good reading stands in while the ECB cannot be reached. */
final readonly class EcbEuroRates implements EuroRatesInterface
{
    private const int FRESH_SECONDS = 3600;
    private const int WAIT_SECONDS = 5;
    private const int RETRY_SECONDS = 60;
    private const string LATEST = 'ecb_euro_rates';
    private const string LAST_GOOD = 'ecb_euro_rates_last_good';

    public function __construct(
        private HttpClientInterface $httpClient,
        private CacheInterface $cache,
        private LoggerInterface $logger,
        private string $ratesUrl,
    ) {
    }

    public function latest(): ?EuroRates
    {
        $read = $this->cache->get(self::LATEST, function (ItemInterface $item): ?array {
            $read = $this->read();
            $item->expiresAfter(null === $read ? self::RETRY_SECONDS : self::FRESH_SECONDS);

            return $read;
        });
        $rates = Type\nullable(Type\shape(['day' => Type\string(), 'perEuro' => Type\dict(Type\string(), Type\float())]))->coerce($read);

        return null === $rates ? null : new EuroRates(new DateTimeImmutable($rates['day']), $rates['perEuro']);
    }

    /** @return ?array{day: string, perEuro: array<string, float>} */
    private function read(): ?array
    {
        try {
            $xml = new SimpleXMLElement($this->httpClient->request('GET', $this->ratesUrl, ['timeout' => self::WAIT_SECONDS, 'max_duration' => self::WAIT_SECONDS])->getContent());
            $xml->registerXPathNamespace('ecb', 'http://www.ecb.int/vocabulary/2002-08-01/eurofxref');
            $day = $xml->xpath('//ecb:Cube[@time]');
            $cubes = $xml->xpath('//ecb:Cube[@currency]');

            if (!\is_array($day) || !isset($day[0]) || !\is_array($cubes) || [] === $cubes) {
                throw new RuntimeException('The ECB answered with no rates.');
            }

            $perEuro = [];

            foreach ($cubes as $cube) {
                $perEuro[(string) $cube['currency']] = Type\float()->coerce((string) $cube['rate']);
            }

            $rates = ['day' => (string) $day[0]['time'], 'perEuro' => $perEuro];
            $this->cache->delete(self::LAST_GOOD);
            $this->cache->get(self::LAST_GOOD, static fn (): array => $rates);

            return $rates;
        } catch (Throwable $exception) {
            $this->logger->warning('The ECB\'s euro reference rates could not be read, so the last good reading stands in.', ['exception' => $exception::class]);

            return Type\nullable(Type\shape(['day' => Type\string(), 'perEuro' => Type\dict(Type\string(), Type\float())]))->coerce(
                $this->cache->get(self::LAST_GOOD, static function (ItemInterface $item): null {
                    $item->expiresAfter(1);

                    return null;
                }),
            );
        }
    }
}
