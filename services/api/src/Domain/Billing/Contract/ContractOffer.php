<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Catalogue\Model\Price;
use App\Domain\Billing\Pricing\FoundingOffer;
use App\Entity\Organisation;
use App\Repository\ContractRepository;
use DateTimeImmutable;
use Psl\Str;

final readonly class ContractOffer
{
    public const string REASON = 'Founding customer';

    public function __construct(
        private FoundingOffer $offer,
        private ContractRepository $contracts,
    ) {
    }

    /** @return array{lastStart: ?string, standardPrice: ?int, discountBasisPoints: ?int, ineligibleReason: ?string} */
    public function quote(Organisation $organisation, DateTimeImmutable $starts, DateTimeImmutable $ends, ?Price $price): array
    {
        $ineligible = $this->ineligibleReason($organisation, $starts, $ends);

        return [
            'lastStart' => $this->offer->lastStart?->format('Y-m-d'),
            'standardPrice' => match (true) {
                $ends->getTimestamp() === self::lastDayOfTerm($starts, 1)->getTimestamp() => $price?->monthly,
                $ends->getTimestamp() === self::lastDayOfTerm($starts, FoundingOffer::MONTHS)->getTimestamp() => $price?->yearly,
                default => null,
            },
            'discountBasisPoints' => null === $ineligible ? FoundingOffer::DISCOUNT_BASIS_POINTS : null,
            'ineligibleReason' => $ineligible,
        ];
    }

    public function ineligibleReason(Organisation $organisation, DateTimeImmutable $starts, DateTimeImmutable $ends): ?string
    {
        return match (true) {
            null === $this->offer->lastStart => 'unconfigured',
            $starts > $this->offer->lastStart => 'starts_after_cutoff',
            $ends > self::lastDayOfTerm($starts, FoundingOffer::MONTHS) => 'term_too_long',
            null !== $this->contracts->findOneBy(['organisation' => $organisation]) => 'repeat_contract',
            default => null,
        };
    }

    private static function lastDayOfTerm(DateTimeImmutable $starts, int $months): DateTimeImmutable
    {
        $month = $starts->modify(Str\format('first day of +%d months', $months));
        $day = (int) $starts->format('j');

        return $day > (int) $month->format('t')
            ? $month->modify('last day of this month')
            : $month->modify(Str\format('%+d days', $day - 2));
    }
}
