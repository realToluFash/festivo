<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Meter\Exception\PriceListUnreadable;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Interfaces\SmsPriceListInterface;
use App\Enum\PriceGap;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;

/** Twilio's price of a text to a country, kept for 24 hours (sc-148721). A read that fails is never kept: the last price read stands in for it, however old (RFC 5861 §4), and the next text reads again. */
final readonly class SmsPriceBook
{
    public const int FRESH_HOURS = 24;

    private const int FIRST_READ_SECONDS = 3;

    /** A last price stands in for an answer, so little is worth waiting for. */
    private const int READ_AGAIN_SECONDS = 1;

    public function __construct(
        private SmsPriceListInterface $smsPriceList,
        private Connection $connection,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function microDollarsPerSegment(string $country): int
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));
        $kept = $this->kept($country);

        if (null !== $kept && $now < $kept['readAt']->modify('+' . self::FRESH_HOURS . ' hours')) {
            return $kept['microDollars'] ?? throw self::nonePublished($country);
        }

        try {
            $read = $this->smsPriceList->microDollarsPerSegment($country, null === ($kept['microDollars'] ?? null) ? self::FIRST_READ_SECONDS : self::READ_AGAIN_SECONDS);
        } catch (PriceListUnreadable $unreadable) {
            $this->logger->warning('The SMS price list could not be read.', ['country' => $country, 'reason' => $unreadable->getMessage(), 'lastRead' => $kept['readAt'] ?? null]);

            return $kept['microDollars'] ?? throw new Unpriced('No SMS price was ever read for ' . $country . ', and none can be read now.');
        }

        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO sms_price_reads (country, micro_dollars, read_at)
                VALUES (:country, :price, :now)
                ON CONFLICT (country) DO UPDATE SET micro_dollars = EXCLUDED.micro_dollars, read_at = EXCLUDED.read_at
                SQL,
            ['country' => $country, 'price' => $read, 'now' => $now],
            ['price' => Types::INTEGER, 'now' => Types::DATETIME_IMMUTABLE],
        );

        return $read ?? throw self::nonePublished($country);
    }

    /** @return ?array{microDollars: ?int, readAt: DateTimeImmutable} */
    private function kept(string $country): ?array
    {
        $row = $this->connection->fetchAssociative('SELECT micro_dollars, read_at FROM sms_price_reads WHERE country = :country', ['country' => $country]);

        return false === $row ? null : [
            'microDollars' => Type\nullable(Type\int())->coerce($row['micro_dollars']),
            'readAt' => new DateTimeImmutable(Type\string()->coerce($row['read_at']), new DateTimeZone('UTC')),
        ];
    }

    private static function nonePublished(string $country): Unpriced
    {
        return new Unpriced('No SMS price is published for ' . $country . '.', PriceGap::NonePublished);
    }
}
