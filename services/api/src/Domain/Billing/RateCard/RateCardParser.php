<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard;

use App\Domain\Billing\Catalogue\CatalogueParser;
use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** The one reader of a rate card's file, as `config/billing/whatsapp-rates/stand-in.json` shows it: USD per message in the file, micro-dollars once read (sc-149052). */
final readonly class RateCardParser
{
    /** The market of every country no other market names. */
    public const string OTHER = 'Other';

    /**
     * @return list<array{name: string, utility: int, marketing: int, countries: list<string>}>
     *
     * @throws RateCardRefused naming the first problem found
     */
    public static function markets(mixed $card): array
    {
        $listed = \is_array($card) ? $card['markets'] ?? null : null;

        if (!\is_array($listed) || [] === $listed) {
            throw new RateCardRefused('The file has no list of markets.');
        }

        $markets = [];
        $marketOf = [];

        foreach ($listed as $market) {
            $name = \is_array($market) ? $market['name'] ?? null : null;

            if (!\is_array($market) || !\is_string($name) || '' === Str\trim($name)) {
                throw new RateCardRefused(Str\format('Market %d has no name.', Iter\count($markets) + 1));
            }

            if (isset($markets[$name])) {
                throw new RateCardRefused(Str\format('%s is listed twice.', $name));
            }

            $countries = self::countries($name, $market['countries'] ?? []);

            foreach ($countries as $country) {
                if (isset($marketOf[$country])) {
                    throw new RateCardRefused($marketOf[$country] === $name
                        ? Str\format('%s names %s twice.', $name, $country)
                        : Str\format('%s is in two markets, %s and %s.', $country, $marketOf[$country], $name));
                }

                $marketOf[$country] = $name;
            }

            $markets[$name] = [
                'name' => $name,
                'utility' => self::microDollars($name, 'utility', $market['utility'] ?? null),
                'marketing' => self::microDollars($name, 'marketing', $market['marketing'] ?? null),
                'countries' => $countries,
            ];
        }

        if (!isset($markets[self::OTHER])) {
            throw new RateCardRefused('There is no Other market, which prices every country no market names.');
        }

        return Vec\values($markets);
    }

    /** @return list<string> */
    private static function countries(string $market, mixed $listed): array
    {
        if (self::OTHER === $market && [] !== $listed) {
            throw new RateCardRefused('Other names countries: it is every country no other market names, so it has no country list.');
        }

        if (self::OTHER !== $market && (!\is_array($listed) || [] === $listed)) {
            throw new RateCardRefused(Str\format('%s has no list of countries.', $market));
        }

        $countries = [];

        foreach (\is_array($listed) ? $listed : [] as $country) {
            if (!\is_string($country) || !CatalogueParser::isAssignedCountry($country)) {
                throw new RateCardRefused(Str\format('%s names %s, which is not an ISO 3166-1 alpha-2 country code.', $market, Json\encode($country)));
            }

            $countries[] = $country;
        }

        return $countries;
    }

    /** Rounded up past a millionth of a dollar, so no price is ever read as less than Meta's. */
    private static function microDollars(string $market, string $category, mixed $dollars): int
    {
        if (null === $dollars) {
            throw new RateCardRefused(Str\format('%s has no %s price.', $market, $category));
        }

        if ((!\is_int($dollars) && !\is_float($dollars)) || !\is_finite($dollars) || $dollars <= 0) {
            throw new RateCardRefused(Str\format('%s has the %s price %s, which is not a number above zero.', $market, $category, \var_export($dollars, true)));
        }

        // Binary fractions put 0.0063 a hair above 6300 micro-dollars, and rounding that up would charge for one more.
        return Math\maxva(1, (int) Math\ceil(Math\round($dollars * 1_000_000, 3)));
    }
}
