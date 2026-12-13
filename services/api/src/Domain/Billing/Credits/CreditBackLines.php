<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\CreditBackLine;
use App\Domain\Billing\Meter\CreditLineReader;
use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
use App\Enum\UsageKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Regex;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What a WhatsApp or SMS use line took, as CreditLineReader groups it in one organisation's time zone, and what applied credit backs returned against its channel and date on the whole account, whichever organisation's page made them (Decided, 11 Dec). A credit back still waiting returns nothing. */
final readonly class CreditBackLines
{
    private const string KEY = '/^used:(whatsapp|sms):(\d{4}-\d{2}-\d{2})$/';

    public function __construct(
        private Connection $connection,
        private CreditLineReader $creditLineReader,
    ) {
    }

    /** @return ?array{0: UsageKind, 1: DateTimeImmutable} the channel and date a line's key names; null for any other line */
    public static function named(string $key): ?array
    {
        $match = Regex\first_match($key, self::KEY);

        if (null === $match) {
            return null;
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $match[2], new DateTimeZone('UTC'));

        return false === $date || $date->format('Y-m-d') !== $match[2] ? null : [UsageKind::from($match[1]), $date];
    }

    public static function keyOf(UsageKind $channel, DateTimeImmutable $date): string
    {
        return 'used:' . $channel->value . ':' . $date->format('Y-m-d');
    }

    /** null when the account sent nothing on that channel that day */
    public function line(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, string $timeZone): ?CreditBackLine
    {
        $used = $this->creditLineReader->usedOn($accountId, $channel, $date, $timeZone);

        if (null === $used) {
            return null;
        }

        return new CreditBackLine($channel, $date, $used['units'], $used['credits'], $this->returned($accountId)[self::keyOf($channel, $date)] ?? 0);
    }

    /** @return array<string, int> what applied credit backs returned, by the key of the line they correct */
    public function returned(Uuid $accountId): array
    {
        $rows = Type\vec(Type\shape(['channel' => Type\string(), 'day' => Type\string(), 'credits' => Type\int()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT channel, to_char(line_date, 'YYYY-MM-DD') AS day, SUM(credits)::int AS credits
                FROM credit_corrections
                WHERE billing_account_id = :account AND kind = :kind AND status = :applied
                GROUP BY channel, line_date
                SQL,
            ['account' => $accountId->toRfc4122(), 'kind' => CreditCorrectionKind::CreditBack->value, 'applied' => CreditCorrectionStatus::Applied->value],
        ));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => ['used:' . $row['channel'] . ':' . $row['day'], $row['credits']]));
    }
}
