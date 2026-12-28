<?php

declare(strict_types=1);

namespace App\Domain\Billing\Pricing;

use App\Domain\Billing\Contract\ContractPrice;
use DateTimeImmutable;
use DateTimeZone;
use InvalidArgumentException;
use Psl\Math;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class FoundingOffer
{
    public const int DISCOUNT_BASIS_POINTS = 4000;
    public const int MONTHS = 12;

    public ?DateTimeImmutable $lastStart;

    public function __construct(
        #[Autowire('%env(ENTERPRISE_OFFER_LAST_START)%')]
        string $lastStart,
    ) {
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $lastStart, new DateTimeZone('UTC'));

        if ('' !== $lastStart && (false === $day || $day->format('Y-m-d') !== $lastStart)) {
            throw new InvalidArgumentException('ENTERPRISE_OFFER_LAST_START must be empty or a date in YYYY-MM-DD form.');
        }

        $this->lastStart = false === $day ? null : $day;
    }

    /** @return ?array{discountBasisPoints: int, months: int, lastStart: string} */
    public function visibleIn(bool $sold, DateTimeImmutable $now): ?array
    {
        if (!$sold || null === $this->lastStart || $now >= $this->lastStart->modify('+1 day')) {
            return null;
        }

        return [
            'discountBasisPoints' => self::DISCOUNT_BASIS_POINTS,
            'months' => self::MONTHS,
            'lastStart' => $this->lastStart->format('Y-m-d'),
        ];
    }

    /** @return non-negative-int */
    public static function introductoryPrice(int $standard): int
    {
        return Math\maxva(0, ContractPrice::charged($standard, self::DISCOUNT_BASIS_POINTS));
    }
}
