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
 * A Cost on an event's menu (sc-100), a dish's or a variant's: an amount with its ISO 4217 code, saved only in the event's currency. A bare amount, or one in another currency, is refused on its field and never relabelled.
 *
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

    /** A string is accepted only to be refused with its own line, rather than as a malformed body. */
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
            return [null, [$this->violation($path, 'validation.cost_currency_required')]];
        }

        $amount = Str\trim($sent['amount']);
        $currency = Str\uppercase(Str\trim($sent['currency'] ?? ''));

        if ('' === $currency) {
            return [null, [$this->violation($path, 'validation.cost_currency_required')]];
        }

        if ($currency !== $eventCurrency) {
            return [null, [$this->violation($path, 'validation.cost_currency_changed', ['{code}' => $eventCurrency])]];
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
     * The refusal names the event's currency now, so a form opened before it changed can show it as the field's prefix.
     *
     * @param list<Violation> $violations
     */
    public static function refused(array $violations, string $eventCurrency): ApiException
    {
        return new ApiException(ErrorCode::ValidationFailed, '', $violations, members: ['currency' => $eventCurrency]);
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return Violation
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
