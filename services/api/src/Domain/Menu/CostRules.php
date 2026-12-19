<?php

declare(strict_types=1);

namespace App\Domain\Menu;

use App\Domain\Menu\Model\LastPrice;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\Money;
use Psl\Str;
use Psl\Type;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * @phpstan-type SentCost string|array{amount: string, currency?: ?string}|null
 * @phpstan-type Violation array{propertyPath: string, message: string, code: string}
 */
final readonly class CostRules
{
    public function __construct(
        private TranslatorInterface $translator,
        private Money $money,
    ) {
    }

    /** @return Type\TypeInterface<SentCost> */
    public static function sent(): Type\TypeInterface
    {
        return Type\nullable(Type\union(Type\string(), Type\shape([
            'amount' => Type\string(),
            'currency' => Type\optional(Type\nullable(Type\string())),
        ])));
    }

    /**
     * @param SentCost $sent
     *
     * @return array{0: ?LastPrice, 1: list<Violation>} the Cost, null to clear it, and what refused it
     */
    public function cost(string|array|null $sent, string $eventCurrency, string $path): array
    {
        if (null === $sent) {
            return [null, []];
        }

        if (!\is_array($sent)) {
            return [null, [$this->violation($path, 'validation.cost_currency_required', code: 'cost_currency_required')]];
        }

        $amount = Str\trim($sent['amount']);
        $currency = Str\uppercase(Str\trim($sent['currency'] ?? ''));

        if ('' === $currency) {
            return [null, [$this->violation($path, 'validation.cost_currency_required', code: 'cost_currency_required')]];
        }

        if ($currency !== $eventCurrency) {
            return [null, [$this->violation($path, 'validation.cost_currency_changed', ['{code}' => $eventCurrency], 'cost_currency_changed')]];
        }

        if ('' === $amount) {
            return [null, []];
        }

        $minor = Money::minorOf($amount, $eventCurrency);

        return null === $minor
            ? [null, [$this->violation($path, 'validation.variant_cost_invalid', ['{example}' => $this->money->example($eventCurrency)])]]
            : [new LastPrice($minor, $eventCurrency), []];
    }

    /**
     * A Cost sent for a dish or variant not on the menu, or for a dish priced by its variants (sc-164045).
     *
     * @return Violation
     */
    public function gone(string $path): array
    {
        return [...$this->violation($path, 'validation.cost_row_gone'), 'code' => ErrorCode::NotFound->value];
    }

    public function refuseStale(string $checkedIn, string $eventCurrency, string $path): void
    {
        if ($checkedIn !== $eventCurrency) {
            throw self::refusedIn([$this->violation($path, 'validation.cost_currency_changed', ['{code}' => $eventCurrency], 'cost_currency_changed')], $eventCurrency);
        }
    }

    /** @param list<Violation> $violations */
    public static function refusedIn(array $violations, string $eventCurrency): ApiException
    {
        return new ApiException(ErrorCode::ValidationFailed, '', $violations, members: ['currency' => $eventCurrency]);
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return Violation
     */
    private function violation(string $path, string $key, array $parameters = [], string $code = ErrorCode::ValidationFailed->value): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, $parameters),
            'code' => $code,
        ];
    }
}
