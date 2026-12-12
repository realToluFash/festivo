<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\Ceilings;
use App\Enum\CostCategory;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\LocaleNumbers;
use App\Locale\Money;
use NumberFormatter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * The ceiling form's checks (sc-90, "Form checks"), made again here so a request that skips the form is refused the same way: each field named, nothing stored.
 *
 * @phpstan-type Sent array{whole?: ?string, categories?: array<string, ?string>}
 */
final readonly class CeilingRules
{
    public function __construct(
        private TranslatorInterface $translator,
        private LocaleNumbers $localeNumbers,
    ) {
    }

    /** @return Type\TypeInterface<Sent> */
    public static function sent(): Type\TypeInterface
    {
        return Type\shape([
            'whole' => Type\optional(Type\nullable(Type\string())),
            'categories' => Type\optional(Type\dict(Type\string(), Type\nullable(Type\string()))),
        ]);
    }

    /** @param Sent $sent an empty or missing field has no ceiling */
    public function ceilings(array $sent, string $currency): Ceilings
    {
        $violations = [];
        $whole = $this->amount('whole', $sent['whole'] ?? null, $currency, $violations);
        $categories = $sent['categories'] ?? [];

        foreach (Vec\keys($categories) as $key) {
            if (null === CostCategory::tryFrom($key)) {
                $violations[] = $this->violation('categories.' . $key, 'validation.budget_category_unknown');
            }
        }

        $categoryMinor = [];

        foreach (CostCategory::cases() as $category) {
            $minor = $this->amount('categories.' . $category->value, $categories[$category->value] ?? null, $currency, $violations);

            if (null !== $minor) {
                $categoryMinor[$category->value] = $minor;
            }
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        return new Ceilings($whole, $categoryMinor);
    }

    /** @param list<array{propertyPath: string, message: string, code: string}> $violations */
    private function amount(string $path, ?string $sent, string $currency, array &$violations): ?int
    {
        $typed = Str\trim($sent ?? '');

        if ('' === $typed) {
            return null;
        }

        $plain = Str\trim(Str\replace_every($typed, [$currency => '', self::symbol($currency) => '']));
        $minor = Money::minorOf($plain, $currency);

        if (null !== $minor) {
            return $minor;
        }

        $violations[] = match (true) {
            Regex\matches($plain, '/^-\s*\d/') => $this->violation($path, 'validation.ceiling_negative'),
            Regex\matches($plain, '/\p{Sc}|\b[A-Z]{3}\b/u') => $this->violation($path, 'validation.ceiling_wrong_currency', ['{currency}' => $currency]),
            Regex\matches($plain, '/^\d{1,15}\.\d+$/') => $this->violation($path, 'validation.ceiling_too_many_decimals', ['{example}' => $this->example($currency)]),
            default => $this->violation($path, 'validation.ceiling_invalid', ['{example}' => $this->example($currency)]),
        };

        return null;
    }

    /** "20,000.50" in the reader's locale, at the currency's minor unit: the example the design's refusals give. */
    private function example(string $currency): string
    {
        $digits = Money::minorDigits($currency);

        return $this->localeNumbers->decimal(0 === $digits ? 20_000 : 20_000.5, $digits);
    }

    private static function symbol(string $currency): string
    {
        $symbol = new NumberFormatter('en@currency=' . $currency, NumberFormatter::CURRENCY)->getSymbol(NumberFormatter::CURRENCY_SYMBOL);

        return false === $symbol || '' === $symbol ? $currency : $symbol;
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string}
     */
    private function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, $parameters),
            'code' => ErrorCode::ValidationFailed->value,
        ];
    }
}
