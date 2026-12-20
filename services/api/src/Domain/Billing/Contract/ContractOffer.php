<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Billing\Pricing\FoundingOffer;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Repository\ContractRepository;
use DateTimeImmutable;
use IntlDateFormatter;
use Psl\Str;

final readonly class ContractOffer
{
    public const string REASON = 'Founding customer';

    public function __construct(
        private FoundingOffer $offer,
        private ContractRepository $contracts,
    ) {
    }

    /** @return array{lastStart: ?string, hadContract: bool, monthlyPrice: ?int, annualPrice: ?int} */
    public function forForm(Organisation $organisation, ?Price $price): array
    {
        return [
            'lastStart' => $this->offer->lastStart?->format('Y-m-d'),
            'hadContract' => $this->hasContract($organisation),
            'monthlyPrice' => $price?->monthly,
            'annualPrice' => $price?->yearly,
        ];
    }

    public function checkDiscount(Organisation $organisation, ContractDetails $details, string $locale): void
    {
        if (self::REASON !== $details->discountReason) {
            return;
        }

        $reason = $this->ineligibleReason($organisation, $details->startsOn, $details->endsOn);
        if (null === $reason && FoundingOffer::DISCOUNT_BASIS_POINTS === $details->discountBasisPoints) {
            return;
        }

        [$message, $parameters] = match ($reason) {
            'unconfigured' => ['validation.contract_founding_unconfigured', []],
            'starts_after_cutoff' => ['validation.contract_founding_starts_after_cutoff', ['%date%' => $this->cutoffWords($locale)]],
            'term_too_long' => ['validation.contract_founding_term_too_long', []],
            'repeat_contract' => ['validation.contract_founding_repeat_contract', ['%organisation%' => $organisation->getName()]],
            default => ['validation.contract_founding_discount', []],
        };

        throw ApiException::validation([[
            'propertyPath' => 'discountReason',
            'message' => $message,
            'code' => ErrorCode::ValidationFailed->value,
            'parameters' => $parameters,
        ]]);
    }

    private function cutoffWords(string $locale): string
    {
        $date = $this->offer->lastStart;
        if (null === $date) {
            return '';
        }

        $formatter = new IntlDateFormatter(SupportedLocales::dates($locale), IntlDateFormatter::LONG, IntlDateFormatter::NONE, 'UTC');

        return $formatter->format($date) ?: $date->format('Y-m-d');
    }

    private function ineligibleReason(Organisation $organisation, DateTimeImmutable $starts, DateTimeImmutable $ends): ?string
    {
        return match (true) {
            null === $this->offer->lastStart => 'unconfigured',
            $starts > $this->offer->lastStart => 'starts_after_cutoff',
            $ends > self::lastDayOfTerm($starts) => 'term_too_long',
            $this->hasContract($organisation) => 'repeat_contract',
            default => null,
        };
    }

    private function hasContract(Organisation $organisation): bool
    {
        return null !== $this->contracts->findOneBy(['organisation' => $organisation]);
    }

    private static function lastDayOfTerm(DateTimeImmutable $starts): DateTimeImmutable
    {
        $month = $starts->modify(Str\format('first day of +%d months', FoundingOffer::MONTHS));
        $day = (int) $starts->format('j');

        return $day > (int) $month->format('t')
            ? $month->modify('last day of this month')
            : $month->modify(Str\format('%+d days', $day - 2));
    }
}
