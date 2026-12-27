<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Evaluation\Price;
use App\AI\Model\Tokens;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;

final readonly class SpendChecker
{
    public const string FAR_ABOVE_NORMAL = "The assistant's spend today is far above normal.";

    private const float FLOOR_USD = 100.0;

    private const float TIMES_THE_MEAN = 3.0;

    private const int DAYS_BEFORE = 7;

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /** @return float the current UTC day's spend so far, in USD */
    public function check(): float
    {
        $today = $this->clock->now()->setTimezone(new DateTimeZone('UTC'))->setTime(0, 0);
        $spent = $this->spentOn($today) ?? 0.0;

        if ($spent <= self::FLOOR_USD) {
            return $spent;
        }

        $mean = $this->meanBefore($today);

        if (null !== $mean && $spent <= self::TIMES_THE_MEAN * $mean) {
            return $spent;
        }

        if ($this->isFirstAlertOf($today)) {
            $this->logger->critical(self::FAR_ABOVE_NORMAL, [
                'day' => $today->format('Y-m-d'),
                'total_usd' => Math\round($spent, 2),
                'seven_day_mean_usd' => null === $mean ? null : Math\round($mean, 2),
            ]);
        }

        return $spent;
    }

    private function meanBefore(DateTimeImmutable $today): ?float
    {
        $days = Vec\filter_nulls(Vec\map(
            Vec\range(1, self::DAYS_BEFORE),
            fn (int $ago): ?float => $this->spentOn($today->modify(Str\format('-%d days', $ago))),
        ));

        return [] === $days ? null : Math\sum_floats($days) / Iter\count($days);
    }

    /** Null for a day with no Anthropic turn. A row is one response, so each is priced alone: Haiku's long-prompt rates turn on its own prompt. */
    private function spentOn(DateTimeImmutable $day): ?float
    {
        $turns = $this->connection->iterateAssociative(
            <<<'SQL'
                SELECT model, input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens
                FROM assistant_interactions
                WHERE provider = 'anthropic' AND occurred_at >= :from AND occurred_at < :until
                SQL,
            ['from' => $day, 'until' => $day->modify('+1 day')],
            ['from' => Types::DATETIME_IMMUTABLE, 'until' => Types::DATETIME_IMMUTABLE],
        );
        $spent = null;

        foreach ($turns as $turn) {
            $spent = ($spent ?? 0.0) + Price::ofOrDearest(Type\nullable(Type\string())->coerce($turn['model']))->usd(new Tokens(
                Type\int()->coerce($turn['input_tokens']),
                Type\int()->coerce($turn['output_tokens']),
                Type\int()->coerce($turn['cache_creation_input_tokens']),
                Type\int()->coerce($turn['cache_read_input_tokens']),
            ));
        }

        return $spent;
    }

    /** Stored before the line is written, so two runs at once cannot both write it. */
    private function isFirstAlertOf(DateTimeImmutable $day): bool
    {
        return 1 === $this->connection->executeStatement(
            'INSERT INTO assistant_spend_alerts (day) VALUES (:day) ON CONFLICT DO NOTHING',
            ['day' => $day],
            ['day' => Types::DATE_IMMUTABLE],
        );
    }
}
