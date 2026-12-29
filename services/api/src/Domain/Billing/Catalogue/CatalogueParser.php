<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue;

use App\Domain\Billing\Catalogue\Exception\CatalogueRefused;
use App\Domain\Billing\Catalogue\Model\Allowance;
use App\Domain\Billing\Catalogue\Model\CreditPack;
use App\Domain\Billing\Catalogue\Model\LimitTerms;
use App\Domain\Billing\Catalogue\Model\NonPayment;
use App\Domain\Billing\Catalogue\Model\PlanCatalogue;
use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Catalogue\Model\TrialTerms;
use App\Domain\Billing\Catalogue\Model\UnitCosts;
use App\Domain\Organisation\Regions;
use App\Enum\CatalogueLimit;
use App\Enum\CataloguePart;
use App\Enum\LimitKind;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\PlanSales;
use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Type\Exception\CoercionException;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The one reader of a catalogue document: every plan, limit, currency and country is checked whole before anything uses it, so a version that is published always reads (sc-3928). */
final readonly class CatalogueParser
{
    /** ISO 3166-1's reserved and user-assigned codes that ICU still lists as regions: none is an assigned country. */
    private const array NOT_ASSIGNED = ['AC', 'CP', 'CQ', 'DG', 'EA', 'IC', 'TA', 'XK'];

    public static function plans(Uuid $versionId, string $name, mixed $terms): PlanCatalogue
    {
        return new PlanCatalogue($versionId, $name, self::planTerms($terms));
    }

    public static function unitCosts(Uuid $versionId, string $name, DateTimeImmutable $effectiveFrom, mixed $terms): UnitCosts
    {
        $terms = self::unitCostTerms($terms);

        return new UnitCosts(
            $versionId,
            $name,
            $effectiveFrom,
            $terms['credit_price'],
            $terms['provider_micro_dollars_per_credit'],
            $terms['email'],
            $terms['ai']['model'],
            $terms['ai']['proposal'],
            $terms['ai']['question'],
            $terms['sms_per_segment'],
            $terms['whatsapp'],
            Vec\map($terms['packs'] ?? [], static fn (array $pack): CreditPack => new CreditPack($pack['credits'], $pack['prices'])),
            $terms['support_approval_above'] ?? null,
            $terms['refund_approval_above_usd_cents'] ?? null,
            $terms['ai']['floor_plan'] ?? null,
        );
    }

    /** @throws CatalogueRefused naming what is wrong */
    public static function check(CataloguePart $part, mixed $terms): void
    {
        self::wholeNumbers($terms);

        match ($part) {
            CataloguePart::Plans => self::planTerms($terms),
            CataloguePart::UnitCosts => self::unitCostTerms($terms),
        };
    }

    public static function isAssignedCountry(string $code): bool
    {
        return Regions::isCountry($code) && !Iter\contains(self::NOT_ASSIGNED, $code);
    }

    /** @return array<string, PlanTerms> */
    private static function planTerms(mixed $terms): array
    {
        try {
            $price = Type\shape(['month' => Type\uint(), 'year' => Type\uint()]);
            $plans = Type\dict(Type\string(), Type\shape([
                'sales' => Type\backed_enum(PlanSales::class),
                'limits' => Type\dict(Type\string(), Type\shape([
                    'kind' => Type\backed_enum(LimitKind::class),
                    'amount' => Type\union(Type\uint(), Type\literal_scalar(Allowance::UNLIMITED)),
                ])),
                'prices' => Type\dict(Type\string(), $price),
                'tier_prices' => Type\optional(Type\shape(['B' => $price, 'C' => $price])),
                'features' => Type\vec(Type\backed_enum(PlanFeature::class)),
                'list_price_published' => Type\optional(Type\bool()),
                'non_payment' => Type\optional(Type\shape([
                    'retry_days' => Type\positive_int(),
                    'read_only_days' => Type\positive_int(),
                ])),
                'support_override_days' => Type\optional(Type\positive_int()),
                'trial' => Type\optional(Type\shape([
                    'days' => Type\positive_int(),
                    'per_organisation' => Type\positive_int(),
                    'extensions' => Type\uint(),
                    'extension_days' => Type\positive_int(),
                ])),
            ]))->coerce($terms);
        } catch (CoercionException $e) {
            throw self::unreadable($e);
        }

        $required = Iter\contains_key($plans, Plan::Solo->value) || Iter\contains_key($plans, Plan::Agency->value)
            ? Plan::cases()
            : [Plan::Free, Plan::Enterprise];
        $missing = Vec\filter($required, static fn (Plan $plan): bool => !Iter\contains_key($plans, $plan->value));

        if ([] !== $missing) {
            throw new CatalogueRefused(Str\format('The catalogue has no %s plan.', Str\join(Vec\map($missing, static fn (Plan $plan): string => $plan->value), ', ')));
        }

        $read = [];

        foreach ($plans as $key => $plan) {
            self::known(null !== Plan::tryFrom($key), $key, 'plan');
            $tierPrices = $plan['tier_prices'] ?? [];

            if ([] !== $tierPrices && !Iter\contains([Plan::Solo->value, Plan::Agency->value], $key)) {
                throw new CatalogueRefused('The ' . $key . ' plan does not have tier prices.');
            }

            foreach (Vec\keys($plan['limits']) as $limit) {
                self::known(null !== CatalogueLimit::tryFrom($limit), $limit, 'limit');
            }

            $absent = Vec\filter(CatalogueLimit::cases(), static fn (CatalogueLimit $limit): bool => !Iter\contains_key($plan['limits'], $limit->value));

            if ([] !== $absent) {
                throw new CatalogueRefused(Str\format('The %s plan has no %s.', $key, Str\join(Vec\map($absent, static fn (CatalogueLimit $limit): string => $limit->value), ', ')));
            }

            foreach ($plan['limits'] as $limit => $line) {
                $expected = CatalogueLimit::from($limit)->kind();

                if ($expected !== $line['kind']) {
                    throw new CatalogueRefused(Str\format('The %s plan gives %s the kind %s, but %s is %s.', $key, $limit, $line['kind']->value, $limit, $expected->value));
                }
            }

            foreach ($plan['features'] as $feature) {
                $required = $feature->requires();

                if (null !== $required && !Iter\contains($plan['features'], $required)) {
                    throw new CatalogueRefused(Str\format('The %s plan has %s without %s.', $key, $feature->value, $required->value));
                }
            }

            self::billedIn('The ' . $key . ' plan', 'every plan', Vec\map(Vec\keys($plan['prices']), static fn (int|string $code): string => (string) $code));

            $read[$key] = new PlanTerms(
                Plan::from($key),
                $plan['sales'],
                Dict\map($plan['limits'], static fn (array $limit): LimitTerms => new LimitTerms(
                    $limit['kind'],
                    Allowance::UNLIMITED === $limit['amount'] ? Allowance::unlimited() : Allowance::of($limit['amount']),
                )),
                Dict\map($plan['prices'], static fn (array $price): Price => new Price($price['month'], $price['year'])),
                Vec\values(Dict\unique_by($plan['features'], static fn (PlanFeature $feature): string => $feature->value)),
                $plan['list_price_published'] ?? true,
                null === ($plan['non_payment'] ?? null) ? null : new NonPayment($plan['non_payment']['retry_days'], $plan['non_payment']['read_only_days']),
                $plan['support_override_days'] ?? null,
                null === ($plan['trial'] ?? null) ? null : new TrialTerms($plan['trial']['days'], $plan['trial']['per_organisation'], $plan['trial']['extensions'], $plan['trial']['extension_days']),
                Dict\map($tierPrices, static fn (array $price): Price => new Price($price['month'], $price['year'])),
            );
        }

        return $read;
    }

    /** @return array{credit_price: array<string, int<0, max>>, provider_micro_dollars_per_credit: int<1, max>, email: int<0, max>, ai: array{model: non-empty-string, proposal: int<0, max>, question: int<0, max>, floor_plan?: int<0, max>}, sms_per_segment: array<string, int<0, max>>, whatsapp: array<string, array<string, int<0, max>>>, packs?: list<array{credits: int<1, max>, prices: array<string, int<1, max>>}>, support_approval_above?: int<0, max>, refund_approval_above_usd_cents?: int<0, max>} */
    private static function unitCostTerms(mixed $terms): array
    {
        try {
            $terms = Type\shape([
                'credit_price' => Type\dict(Type\string(), Type\uint()),
                'provider_micro_dollars_per_credit' => Type\positive_int(),
                'email' => Type\uint(),
                'ai' => Type\shape([
                    'model' => Type\non_empty_string(),
                    'proposal' => Type\uint(),
                    'question' => Type\uint(),
                    'floor_plan' => Type\optional(Type\uint()),
                ]),
                'sms_per_segment' => Type\dict(Type\string(), Type\uint()),
                'whatsapp' => Type\dict(Type\string(), Type\dict(Type\string(), Type\uint())),
                'packs' => Type\optional(Type\vec(Type\shape([
                    'credits' => Type\positive_int(),
                    'prices' => Type\dict(Type\string(), Type\positive_int()),
                ]))),
                'support_approval_above' => Type\optional(Type\uint()),
                'refund_approval_above_usd_cents' => Type\optional(Type\uint()),
            ])->coerce($terms);
        } catch (CoercionException $e) {
            throw self::unreadable($e);
        }

        self::currencies(Vec\keys($terms['credit_price']));
        self::countries(Vec\keys($terms['sms_per_segment']));

        foreach ($terms['whatsapp'] as $category => $byCountry) {
            // A service message is priced at the utility rate, so a version never prices it apart (sc-3929, 7 Nov).
            self::known(!Iter\contains([null, WhatsAppCategory::Service], WhatsAppCategory::tryFrom($category)), $category, 'WhatsApp category');
            self::countries(Vec\keys($byCountry));
        }

        $previous = 0;

        foreach ($terms['packs'] ?? [] as $pack) {
            if ($pack['credits'] <= $previous) {
                throw new CatalogueRefused(Str\format('The pack of %d credits is listed after one of %d: packs are listed smallest first, each once.', $pack['credits'], $previous));
            }

            self::billedIn(Str\format('The pack of %d credits', $pack['credits']), 'every pack', Vec\map(Vec\keys($pack['prices']), static fn (int|string $code): string => (string) $code));
            $previous = $pack['credits'];
        }

        return $terms;
    }

    /** Psl's integer types coerce 249.0 to 249, and the document is stored as sent, so a float that reads whole would be kept as a float. */
    private static function wholeNumbers(mixed $terms): void
    {
        if (\is_float($terms)) {
            throw new CatalogueRefused(Str\format('%s is written with a decimal point: every amount in the catalogue is an integer.', \var_export($terms, true)));
        }

        if (\is_array($terms)) {
            foreach ($terms as $value) {
                self::wholeNumbers($value);
            }
        }
    }

    private static function unreadable(CoercionException $e): CatalogueRefused
    {
        return new CatalogueRefused('The catalogue document does not read: ' . $e->getMessage(), previous: $e);
    }

    private static function known(bool $isKnown, string $value, string $what): void
    {
        if (!$isKnown) {
            throw new CatalogueRefused(Str\format('"%s" is not a %s the catalogue knows.', $value, $what));
        }
    }

    /** @param list<string> $codes */
    private static function billedIn(string $what, string $every, array $codes): void
    {
        foreach (Price::CURRENCIES as $currency) {
            if (!Iter\contains($codes, $currency)) {
                throw new CatalogueRefused(Str\format('%s has no %s price: %s is priced in exactly %s.', $what, $currency, $every, Str\join(Price::CURRENCIES, ', ')));
            }
        }

        foreach ($codes as $code) {
            if (!Iter\contains(Price::CURRENCIES, $code)) {
                throw new CatalogueRefused(Str\format('%s has a %s price, which Soirely does not bill in: %s is priced in exactly %s.', $what, $code, $every, Str\join(Price::CURRENCIES, ', ')));
            }
        }
    }

    /** @param list<array-key> $codes */
    private static function currencies(array $codes): void
    {
        foreach ($codes as $code) {
            if (!Regex\matches((string) $code, '/^[A-Z]{3}$/')) {
                throw new CatalogueRefused(Str\format('"%s" is not an ISO 4217 currency code.', (string) $code));
            }
        }
    }

    /** @param list<array-key> $codes */
    private static function countries(array $codes): void
    {
        foreach ($codes as $code) {
            if (!self::isAssignedCountry((string) $code)) {
                throw new CatalogueRefused(Str\format('"%s" is not an assigned ISO 3166-1 alpha-2 country code.', (string) $code));
            }
        }
    }
}
