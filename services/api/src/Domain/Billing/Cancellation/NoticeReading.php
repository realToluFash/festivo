<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Enum\NoticeEvidenceKind as Kind;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** What the notice evidence on one payment says of the buyer's last day to cancel (Legal on sc-134204).
 *  @phpstan-import-type Purchase from CancellationBook
 *  @phpstan-import-type Notice from CancellationBook */
final readonly class NoticeReading
{
    private const int WINDOW_DAYS = 14;

    /** @var list<Notice> the entries no later one corrects */
    private array $standing;

    /** @param Purchase $purchase
     *  @param list<Notice> $entries */
    public function __construct(
        private array $purchase,
        array $entries,
    ) {
        $corrected = Vec\filter_nulls(Vec\map($entries, static fn (array $entry): ?string => $entry['corrects']));
        $this->standing = Vec\filter($entries, static fn (array $entry): bool => !Iter\contains($corrected, $entry['id']));
    }

    public function has(Kind ...$kinds): bool
    {
        return Iter\any($this->standing, static fn (array $entry): bool => Iter\contains($kinds, $entry['kind']));
    }

    public function latest(Kind $kind): ?string
    {
        return self::last(Vec\map(Vec\filter($this->standing, static fn (array $entry): bool => $kind === $entry['kind']), static fn (array $entry): ?string => $entry['on']));
    }

    public function isUnproven(): bool
    {
        return null === $this->latest(Kind::Late)
            && ($this->has(Kind::Missing, Kind::LateUnknown, Kind::NotProven) || !$this->has(Kind::OnTime));
    }

    /** With no verified notice, no last day is agreed outside the UK, the EU and the EEA. */
    public function isLastDayUnknown(): bool
    {
        return $this->isUnproven() && null === $this->longest();
    }

    public function leastLastDay(): string
    {
        $late = $this->latest(Kind::Late);

        return self::last([
            $this->fourteenth(),
            $this->isUnproven() ? $this->longest() : null,
            null === $late ? null : $this->afterLate($late),
            $this->latest(Kind::LaterGiven),
        ]) ?? $this->fourteenth();
    }

    /** Every purchase outside the UK and Nigeria is reviewed by Legal, even when the notice came on time. */
    public function isReviewedByPurchase(): bool
    {
        return 'uk' !== $this->purchase['where'] && 'nigeria' !== $this->purchase['where'];
    }

    public function needsLegal(): bool
    {
        return $this->isReviewedByPurchase() || !$this->isOnTime();
    }

    public function isOnTime(): bool
    {
        return $this->has(Kind::OnTime) && !$this->has(Kind::Late, Kind::LateUnknown, Kind::Missing, Kind::NotProven);
    }

    /** @return array{code: string, late: ?string, given: ?string} */
    public function windowWords(): array
    {
        $late = $this->latest(Kind::Late);

        return [
            'code' => match (true) {
                $this->has(Kind::LaterReported) => 'reported',
                null !== $late => 'late',
                $this->isLastDayUnknown() => 'unknown',
                $this->isUnproven() => 'longest',
                default => 'onTime',
            },
            'late' => $late,
            'given' => $this->latest(Kind::LaterGiven),
        ];
    }

    /** The entry that gives the buyer the least last day now, for a refusal it reopens.
     *  @return ?Notice */
    public function deciding(): ?array
    {
        $least = $this->leastLastDay();
        $unproven = $this->isUnproven() && ($this->isLastDayUnknown() || $least === $this->longest());

        return Iter\first(Vec\filter($this->standing, fn (array $entry): bool => match ($entry['kind']) {
            Kind::Missing, Kind::LateUnknown, Kind::NotProven => $unproven,
            Kind::LaterGiven => $entry['on'] === $least,
            Kind::Late => null !== $entry['on'] && $this->afterLate($entry['on']) === $least,
            default => false,
        }));
    }

    private function fourteenth(): string
    {
        return SentTime::addDays($this->purchase['day'], self::WINDOW_DAYS);
    }

    /** In the UK the day a late notice is given is day 1. */
    private function afterLate(string $received): string
    {
        return SentTime::addDays($received, 'uk' === $this->purchase['where'] ? self::WINDOW_DAYS - 1 : self::WINDOW_DAYS);
    }

    /** 12 months after the 14th day in the EU and EEA, and the last day of the 12 months beginning with it in the UK. */
    private function longest(): ?string
    {
        $fourteenth = $this->fourteenth();
        $year = new DateTimeImmutable($fourteenth, new DateTimeZone('UTC'))->modify('+1 year')->format('Y-m-d');

        return match ($this->purchase['where']) {
            'uk' => SentTime::addDays($year, -1),
            // 29 February has no anniversary, and PHP rolls it on to 1 March.
            'eea' => '02-29' === Str\slice($fourteenth, 5) ? SentTime::addDays($year, -1) : $year,
            default => null,
        };
    }

    /** @param list<?string> $days */
    private static function last(array $days): ?string
    {
        return Iter\last(Vec\sort(Vec\filter_nulls($days)));
    }
}
