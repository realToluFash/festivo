<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\CreditBackLine;
use App\Domain\Billing\Meter\CreditLineReader;
use App\Enum\UsageKind;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Regex;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What a WhatsApp or SMS use line took, and what applied credit backs on the whole account count against it: for each stretch they cover, the smaller of what they returned and the sends the line shares with it (sc-169340). */
final readonly class CreditBackLines
{
    private const string KEY = '/^used:(whatsapp|sms):(\d{4}-\d{2}-\d{2})$/';

    public function __construct(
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

    /** null when the account sent nothing on that channel in that organisation's day */
    public function line(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, string $timeZone): ?CreditBackLine
    {
        $zone = new DateTimeZone($timeZone);
        $from = new DateTimeImmutable($date->format('Y-m-d') . ' 00:00:00', $zone);

        return $this->within($accountId, $channel, $date, $from->setTimezone(new DateTimeZone('UTC')), $from->modify('+1 day')->setTimezone(new DateTimeZone('UTC')));
    }

    /** The line a credit back keeps, over the stretch it was made on whatever its organisation's time zone is now; null when nothing was sent in it. */
    public function within(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, DateTimeImmutable $from, DateTimeImmutable $until): ?CreditBackLine
    {
        $used = $this->creditLineReader->usedWithin($accountId, $channel, $from, $until);

        if (null === $used) {
            return null;
        }

        $returned = $this->creditLineReader->creditedBackWithin($accountId, $channel, $from, $until);

        return new CreditBackLine($channel, $date, $from, $until, $used['units'], $used['credits'], $returned);
    }

    /** @return array<string, int> what applied credit backs count against each use line as one organisation's time zone groups them, by the line's key */
    public function returned(Uuid $accountId, string $timeZone): array
    {
        return Dict\from_entries(Vec\map(
            $this->creditLineReader->creditedBackByDay($accountId, $timeZone),
            static fn (array $row): array => ['used:' . $row['channel'] . ':' . $row['day'], $row['credits']],
        ));
    }
}
