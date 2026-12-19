<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax;

use App\Domain\Billing\Catalogue\Model\PlanCatalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Tax\Model\CountryTerms;
use App\Domain\Organisation\Regions;
use App\Enum\Plan;
use App\Enum\TaxName;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Yaml\Yaml;
use UnexpectedValueException;

/** The per-country table in `config/billing/countries.yaml` (sc-3940): a row is configuration ops review, and a country with none takes the default. */
final readonly class CountryTable
{
    private const array EEA = [
        'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE',
        'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
    ];

    private CountryTerms $default;

    /** @var array<string, 'B'|'C'> */
    private array $tiers;

    /** @var array<string, CountryTerms> */
    private array $countries;

    public function __construct(
        #[Autowire('%kernel.project_dir%/config/billing/countries.yaml')]
        string $path,
    ) {
        $row = Type\shape([
            'currency' => Type\string(),
            'tax_name' => Type\backed_enum(TaxName::class),
            'with_tax' => Type\bool(),
            'tax_id' => Type\bool(),
            'sold' => Type\bool(),
        ]);
        $table = Type\shape([
            'default' => $row,
            'countries' => Type\dict(Type\string(), $row),
            'tiers' => Type\shape([
                'B' => Type\vec(Type\string()),
                'C' => Type\vec(Type\string()),
            ]),
        ])->coerce(Yaml::parseFile($path));

        foreach ($table['countries'] as $code => $_) {
            if (!Regions::isCountry($code)) {
                throw new UnexpectedValueException('The country table has a row for ' . $code . ', which is not a country.');
            }
        }

        $terms = static function (array $row): CountryTerms {
            if (!Iter\contains(Price::CURRENCIES, $row['currency'])) {
                throw new UnexpectedValueException('The country table bills in ' . $row['currency'] . ', which no plan is priced in.');
            }

            return new CountryTerms($row['currency'], $row['tax_name'], $row['with_tax'], $row['tax_id'], $row['sold']);
        };

        $this->default = $terms($table['default']);
        $this->countries = Dict\map($table['countries'], $terms);
        $tiers = [];

        foreach ($table['tiers'] as $tier => $codes) {
            foreach ($codes as $code) {
                $country = $this->of($code);

                if (!Regions::isCountry($code) || Iter\contains(self::EEA, $code) || !$country->sold
                    || 'USD' !== $country->currency || isset($tiers[$code])
                ) {
                    throw new UnexpectedValueException('The country table cannot place ' . $code . ' in tier ' . $tier . '.');
                }

                $tiers[$code] = $tier;
            }
        }

        $this->tiers = $tiers;
    }

    public function of(string $countryCode): CountryTerms
    {
        return $this->countries[$countryCode] ?? $this->default;
    }

    public function planPrice(PlanTerms $plan, string $countryCode, ?string $currency = null, ?PlanCatalogue $offered = null): ?Price
    {
        $country = $this->of($countryCode);

        if (!$country->sold) {
            return null;
        }

        $currency ??= $country->currency;

        $tier = $this->tiers[$countryCode] ?? null;

        if ('USD' === $currency && null !== $tier && Iter\contains([Plan::Solo, Plan::Agency], $plan->plan)) {
            $tierPrice = ($offered?->plan($plan->plan) ?? $plan)->tierPrice($tier);

            return $tierPrice ?? $plan->price($currency);
        }

        return $plan->price($currency);
    }

    /** @return list<string> every country whose row offers a tax ID */
    public function offeringTaxId(): array
    {
        return Vec\keys(Dict\filter($this->countries, static fn (CountryTerms $terms): bool => $terms->taxIdOffered));
    }
}
