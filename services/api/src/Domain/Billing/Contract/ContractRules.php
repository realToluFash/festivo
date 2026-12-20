<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Billing\Pricing\FoundingOffer;
use App\Enum\ErrorCode;
use App\Enum\PaymentTerms;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** The staff form's checks (sc-613): each refusal is beside its field, and nothing goes to the provider while one stands. */
final class ContractRules
{
    public const int PURCHASE_ORDER_MAXIMUM = 100;

    private const string AMOUNT = '/^\d+(\.\d{1,2})?$/';

    /**
     * @param array{startsOn: string, endsOn: string, price: string, discount: ?string, discountReason: ?string, paymentTerms: PaymentTerms, purchaseOrder: ?string, billingContacts: list<string>, reason: string} $body
     *
     * @throws ApiException each refusal, by field
     */
    public static function check(array $body): ContractDetails
    {
        [$startsOn, $endsOn, $violations] = self::term($body['startsOn'], $body['endsOn']);

        $priceTyped = Str\replace(Str\trim($body['price']), ',', '');
        $price = self::minor($priceTyped);

        if ('' === $priceTyped) {
            $violations[] = self::violation('price', 'validation.contract_price_blank');
        } elseif (null === $price || $price <= 0) {
            $violations[] = self::violation('price', 'validation.contract_price_above');
        }

        $discountTyped = Str\trim($body['discount'] ?? '');
        $discount = '' === $discountTyped ? null : self::minor($discountTyped);
        $discountReason = self::optional($body['discountReason']);

        if (null !== $discountReason && Str\lowercase($discountReason) === Str\lowercase(ContractOffer::REASON)) {
            $discountReason = ContractOffer::REASON;
        }

        if ('' !== $discountTyped) {
            if (null === $discount || $discount <= 0 || $discount >= 10_000) {
                $violations[] = self::violation('discount', 'validation.contract_discount_range');
            } elseif (null === $discountReason) {
                $violations[] = self::violation('discountReason', 'validation.contract_discount_reason');
            }
        }

        $purchaseOrder = self::optional($body['purchaseOrder']);

        if (null !== $purchaseOrder && VisibleText::length($purchaseOrder) > self::PURCHASE_ORDER_MAXIMUM) {
            $violations[] = self::violation('purchaseOrder', 'validation.contract_purchase_order_long');
        }

        $contacts = Vec\map($body['billingContacts'], Str\trim(...));
        $filled = Vec\filter($contacts, static fn (string $contact): bool => '' !== $contact);

        foreach ($contacts as $index => $contact) {
            if ('' !== $contact && false === \filter_var($contact, \FILTER_VALIDATE_EMAIL)) {
                $violations[] = self::violation(Str\format('billingContacts[%d]', $index), 'validation.email_invalid');
            }
        }

        if ([] === $filled) {
            $violations[] = self::violation('billingContacts[0]', 'validation.contract_contact_none');
        }

        $reason = Str\trim($body['reason']);

        if ('' === $reason) {
            $violations[] = self::violation('reason', 'validation.contract_reason_blank');
        }

        if ([] !== $violations || null === $startsOn || null === $endsOn || null === $price) {
            throw ApiException::validation($violations);
        }

        return new ContractDetails(
            $startsOn,
            $endsOn,
            $price,
            $discount,
            null === $discount ? null : $discountReason,
            $body['paymentTerms'],
            $purchaseOrder,
            Vec\values(Vec\unique($filled)),
            $reason,
        );
    }

    /** @return Type\TypeInterface<array{startsOn: string, endsOn: string, price: string, discount: ?string, discountReason: ?string, paymentTerms: PaymentTerms, purchaseOrder: ?string, billingContacts: list<string>, reason: string}> */
    public static function shape(): Type\TypeInterface
    {
        return Type\shape([
            'startsOn' => Type\string(),
            'endsOn' => Type\string(),
            'price' => Type\string(),
            'discount' => Type\nullable(Type\string()),
            'discountReason' => Type\nullable(Type\string()),
            'paymentTerms' => Type\backed_enum(PaymentTerms::class),
            'purchaseOrder' => Type\nullable(Type\string()),
            'billingContacts' => Type\vec(Type\string()),
            'reason' => Type\string(),
        ]);
    }

    /** @return array{DateTimeImmutable, DateTimeImmutable} */
    public static function quoteTerm(string $starts, string $ends): array
    {
        [$startsOn, $endsOn, $violations] = self::term($starts, $ends);

        if ([] !== $violations || null === $startsOn || null === $endsOn) {
            throw ApiException::validation($violations);
        }

        return [$startsOn, $endsOn];
    }

    public static function checkFounding(?string $ineligibleReason, ?int $discount): void
    {
        if (null !== $ineligibleReason) {
            $key = match ($ineligibleReason) {
                'unconfigured' => 'validation.contract_founding_unconfigured',
                'starts_after_cutoff' => 'validation.contract_founding_starts_after_cutoff',
                'term_too_long' => 'validation.contract_founding_term_too_long',
                'repeat_contract' => 'validation.contract_founding_repeat_contract',
                default => 'validation.contract_founding_ineligible',
            };

            throw ApiException::validation([self::violation('discountReason', $key)]);
        }

        if (FoundingOffer::DISCOUNT_BASIS_POINTS !== $discount) {
            throw ApiException::validation([self::violation('discountReason', 'validation.contract_founding_discount')]);
        }
    }

    /** @return array{?DateTimeImmutable, ?DateTimeImmutable, list<array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>}>} */
    private static function term(string $starts, string $ends): array
    {
        $violations = [];
        $startsOn = self::day($starts);
        $endsOn = self::day($ends);

        if (null === $startsOn) {
            $violations[] = self::violation('startsOn', 'validation.contract_start_blank');
        }

        if (null === $endsOn) {
            $violations[] = self::violation('endsOn', 'validation.contract_end_blank');
        } elseif (null !== $startsOn && $endsOn <= $startsOn) {
            $violations[] = self::violation('endsOn', 'validation.contract_end_order');
        }

        return [$startsOn, $endsOn, $violations];
    }

    private static function day(string $typed): ?DateTimeImmutable
    {
        $typed = Str\trim($typed);

        if (!Regex\matches($typed, '/^\d{4}-\d{2}-\d{2}$/')) {
            return null;
        }

        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $typed, new DateTimeZone('UTC'));

        return false === $day || $day->format('Y-m-d') !== $typed ? null : $day;
    }

    /** Hundredths of the typed number: the minor unit of a price, or the basis points of a percentage. */
    private static function minor(string $typed): ?int
    {
        if (!Regex\matches($typed, self::AMOUNT)) {
            return null;
        }

        $whole = Str\before($typed, '.') ?? $typed;
        $fraction = Str\pad_right(Str\after($typed, '.') ?? '', 2, '0');

        return Str\to_int($whole . $fraction);
    }

    private static function optional(?string $typed): ?string
    {
        $trimmed = Str\trim($typed ?? '');

        return '' === $trimmed ? null : $trimmed;
    }

    /** @return array{propertyPath: string, message: string, code: string, parameters: array<string, int|string>} */
    private static function violation(string $path, string $key): array
    {
        return [
            'propertyPath' => $path,
            'message' => $key,
            'code' => ErrorCode::ValidationFailed->value,
            'parameters' => [],
        ];
    }
}
