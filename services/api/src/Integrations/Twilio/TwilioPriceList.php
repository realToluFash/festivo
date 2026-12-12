<?php

declare(strict_types=1);

namespace App\Integrations\Twilio;

use App\Domain\Billing\Meter\Exception\PriceListUnreadable;
use App\Domain\Billing\Meter\Interfaces\SmsPriceListInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Type\Exception\CoercionException;
use SensitiveParameter;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** Twilio's Pricing API, Messaging Countries: `base_price` is the list price and `current_price` the account's own after its discounts, which is never read (sc-148721). */
final readonly class TwilioPriceList implements SmsPriceListInterface
{
    private const int TIMEOUT_SECONDS = 3;

    /** Twilio's code for a country its list does not have; any other 404 is a wrong address, not an answer. */
    private const int NOT_FOUND = 20404;

    public function __construct(
        private HttpClientInterface $http,
        private string $apiBase,
        private string $keySid,
        #[SensitiveParameter]
        private string $keySecret,
    ) {
    }

    public function microDollarsPerSegment(string $country): ?int
    {
        try {
            $response = $this->http->request('GET', Str\trim_right($this->apiBase, '/') . '/v1/Messaging/Countries/' . \rawurlencode($country), [
                'auth_basic' => [$this->keySid, $this->keySecret],
                'timeout' => self::TIMEOUT_SECONDS,
                'max_duration' => self::TIMEOUT_SECONDS,
            ]);
            $status = $response->getStatusCode();
            $body = $response->toArray(false);
        } catch (ExceptionInterface $unreachable) {
            throw new PriceListUnreadable($unreachable::class, previous: $unreachable);
        }

        if (404 === $status && self::NOT_FOUND === ($body['code'] ?? null)) {
            return null;
        }

        if (200 !== $status) {
            throw new PriceListUnreadable('It answered ' . $status . '.');
        }

        try {
            $list = Type\shape([
                'price_unit' => Type\string(),
                'outbound_sms_prices' => Type\vec(Type\shape([
                    'prices' => Type\vec(Type\shape(['base_price' => Type\numeric_string()], true)),
                ], true)),
            ], true)->coerce($body);
        } catch (CoercionException $malformed) {
            throw new PriceListUnreadable('It answered no price list.', previous: $malformed);
        }

        if ('USD' !== Str\uppercase($list['price_unit'])) {
            throw new PriceListUnreadable('It answered in ' . $list['price_unit'] . '.');
        }

        $prices = Iter\reduce($list['outbound_sms_prices'], static fn (array $all, array $carrier): array => [...$all, ...$carrier['prices']], []);
        $dearest = Iter\reduce($prices, static fn (int $most, array $price): int => Math\maxva($most, self::microDollars($price['base_price'])), 0);

        return $dearest > 0 ? $dearest : null;
    }

    /**
     * Rounded up past the sixth decimal, after float noise is taken off, so `0.0630` is 63000 and not 63001.
     *
     * @param numeric-string $dollars
     */
    private static function microDollars(string $dollars): int
    {
        return (int) Math\ceil(Math\round((float) $dollars * 1_000_000, 3));
    }
}
