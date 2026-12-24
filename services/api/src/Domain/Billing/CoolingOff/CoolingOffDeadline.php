<?php

declare(strict_types=1);

namespace App\Domain\Billing\CoolingOff;

use DateTimeImmutable;
use DateTimeZone;
use Psl\Regex;

/**
 * @phpstan-type Transaction array{id: non-empty-string, country: ?string, billedAt: ?DateTimeImmutable, capturedAt: ?DateTimeImmutable}
 * @phpstan-type Notice array{timely?: non-empty-string, late?: array{receivedOn: ?string, source: non-empty-string}, failed?: bool, laterDateUnverified?: bool}
 * @phpstan-type EvidenceDeadline array{at: DateTimeImmutable|string, source: non-empty-string}
 * @phpstan-type Deadline array{endsAt: DateTimeImmutable, day: string, zone: string, source: string}
 * @phpstan-type LocalDeadline array{deadline: Deadline, evidenceCase: 'timely'|'late'|'outside_limit', noticeSource: ?string, baseDay: string, marginDays: int}
 */
final readonly class CoolingOffDeadline
{
    private const int WINDOW_DAYS = 14;
    private const int VISIBILITY_MARGIN_DAYS = 28;

    /**
     * @param Transaction                                                                   $firstPayment
     * @param ?Transaction                                                                  $yearlySwitch
     * @param array<string, non-empty-list<DateTimeZone>>                                   $zonesByCountry
     * @param array<string, Notice>                                                         $purchaseNotices
     * @param ?array{startsOn: string, source: non-empty-string, version: non-empty-string} $approvedNoticeCoverage
     * @param array<string, list<EvidenceDeadline>>                                         $purchaseDeadlines
     *
     * @return array{transaction: string, purchasedAt: DateTimeImmutable, country: string, deadline: Deadline, countriesChecked: array<string, LocalDeadline>}|null
     */
    public function eea(
        array $firstPayment,
        ?array $yearlySwitch,
        ?string $recordedCountry,
        array $zonesByCountry,
        array $purchaseNotices = [],
        ?array $approvedNoticeCoverage = null,
        array $purchaseDeadlines = [],
    ): ?array {
        $transaction = $yearlySwitch ?? $firstPayment;
        $country = $transaction['country'];
        $billedAt = $transaction['billedAt'];
        $capturedAt = $transaction['capturedAt'];
        $notice = $purchaseNotices[$transaction['id']] ?? [];
        if (null === $country || null === $billedAt || null === $capturedAt || ($notice['laterDateUnverified'] ?? false)) {
            return null;
        }

        $purchasedAt = $billedAt > $capturedAt ? $billedAt : $capturedAt;
        $countries = null !== $recordedCountry && $recordedCountry !== $country ? [$country, $recordedCountry] : [$country];
        $countriesChecked = [];
        $latest = null;
        $governingCountry = $country;

        foreach ($countries as $countryToCheck) {
            $zones = $zonesByCountry[$countryToCheck] ?? null;
            if (null === $zones) {
                return null;
            }

            $zone = $this->latestZone($zones, $purchasedAt);
            $purchaseDay = self::localDay($purchasedAt, $zone);
            $local = $this->localDeadline($purchaseDay, $zone, $notice, $approvedNoticeCoverage);

            $countriesChecked[$countryToCheck] = $local;
            $deadline = $local['deadline'];
            foreach ($purchaseDeadlines[$transaction['id']] ?? [] as $evidence) {
                $provided = $this->providedDeadline($evidence['at'], $zone, $evidence['source']);
                if (null === $provided) {
                    return null;
                }
                if ($provided['endsAt'] > $deadline['endsAt']) {
                    $deadline = $provided;
                }
            }

            if (null === $latest || $deadline['endsAt'] > $latest['endsAt']) {
                $latest = $deadline;
                $governingCountry = $countryToCheck;
            }
        }

        return [
            'transaction' => $transaction['id'],
            'purchasedAt' => $purchasedAt,
            'country' => $governingCountry,
            'deadline' => $latest,
            'countriesChecked' => $countriesChecked,
        ];
    }

    /** @return ?Deadline */
    public function baseline(
        ?string $country,
        ?DateTimeImmutable $purchasedAt,
        ?DateTimeZone $zoneAtQualifyingEvent,
        ?DateTimeImmutable $qualifyingAnnualRenewal,
        bool $noticeVerified,
        ?string $confirmedLastDay = null,
    ): ?array {
        $zone = 'GB' === $country ? new DateTimeZone('Europe/London') : $zoneAtQualifyingEvent;
        $event = 'GB' === $country ? ($qualifyingAnnualRenewal ?? $purchasedAt) : $purchasedAt;
        if (null === $country || null === $event || null === $zone) {
            return null;
        }

        $day = self::localDay($event, $zone)->modify('+' . self::WINDOW_DAYS . ' days');
        $confirmed = null === $confirmedLastDay ? null : self::parseDay($confirmedLastDay);
        if (null !== $confirmed && $confirmed > $day) {
            return self::endOfDay($confirmed, $zone, 'confirmed');
        }

        return $noticeVerified && (null === $confirmedLastDay || null !== $confirmed)
            ? self::endOfDay($day, $zone, 'baseline')
            : null;
    }

    /**
     * @param Notice                                                                        $notice
     * @param ?array{startsOn: string, source: non-empty-string, version: non-empty-string} $coverage
     *
     * @return LocalDeadline
     */
    private function localDeadline(DateTimeImmutable $purchaseDay, DateTimeZone $zone, array $notice, ?array $coverage): array
    {
        $initial = $purchaseDay->modify('+' . self::WINDOW_DAYS . ' days');
        $received = isset($notice['late']['receivedOn']) ? self::parseDay($notice['late']['receivedOn']) : null;
        $coverageStart = null === $coverage ? null : self::parseDay($coverage['startsOn']);
        $case = 'outside_limit';
        $source = null;
        $baseDay = self::anniversary($initial);

        if (isset($notice['late']) && null !== $received && $received >= $purchaseDay && $received <= self::anniversary($purchaseDay)) {
            $case = 'late';
            $source = $notice['late']['source'];
            $baseDay = $received->modify('+' . self::WINDOW_DAYS . ' days');
        } elseif (!isset($notice['late']) && !($notice['failed'] ?? false)) {
            $source = $notice['timely'] ?? null;
            if (null === $source && null !== $coverage && null !== $coverageStart && $purchaseDay >= $coverageStart) {
                $source = $coverage['source'] . ' (' . $coverage['version'] . ')';
            }
            if (null !== $source) {
                $case = 'timely';
                $baseDay = $initial;
            }
        }

        return [
            'deadline' => self::endOfDay($baseDay->modify('+' . self::VISIBILITY_MARGIN_DAYS . ' days'), $zone, 'local'),
            'evidenceCase' => $case,
            'noticeSource' => $source,
            'baseDay' => $baseDay->format('Y-m-d'),
            'marginDays' => self::VISIBILITY_MARGIN_DAYS,
        ];
    }

    /** @param non-empty-list<DateTimeZone> $zones */
    private function latestZone(array $zones, DateTimeImmutable $purchasedAt): DateTimeZone
    {
        $day = self::localDay($purchasedAt, new DateTimeZone('UTC'))->modify('+1 day');
        $latest = $zones[0];
        foreach ($zones as $zone) {
            if (self::startOf($day, $zone) > self::startOf($day, $latest)) {
                $latest = $zone;
            }
        }

        return $latest;
    }

    /** @return ?Deadline */
    private function providedDeadline(DateTimeImmutable|string $at, DateTimeZone $zone, string $source): ?array
    {
        if ($at instanceof DateTimeImmutable) {
            return [
                'endsAt' => $at->setTimezone(new DateTimeZone('UTC'))->modify('+1 microsecond'),
                'day' => self::localDay($at, $zone)->format('Y-m-d'),
                'zone' => $zone->getName(),
                'source' => $source,
            ];
        }

        $day = self::parseDay($at);

        return null === $day ? null : self::endOfDay($day, $zone, $source);
    }

    /** @return Deadline */
    private static function endOfDay(DateTimeImmutable $day, DateTimeZone $zone, string $source): array
    {
        return [
            'endsAt' => self::startOf($day->modify('+1 day'), $zone),
            'day' => $day->format('Y-m-d'),
            'zone' => $zone->getName(),
            'source' => $source,
        ];
    }

    private static function startOf(DateTimeImmutable $day, DateTimeZone $zone): DateTimeImmutable
    {
        return new DateTimeImmutable($day->format('Y-m-d') . ' 00:00:00', $zone);
    }

    private static function localDay(DateTimeImmutable $instant, DateTimeZone $zone): DateTimeImmutable
    {
        return new DateTimeImmutable($instant->setTimezone($zone)->format('Y-m-d'), new DateTimeZone('UTC'));
    }

    private static function parseDay(string $date): ?DateTimeImmutable
    {
        if (!Regex\matches($date, '/\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z/')) {
            return null;
        }
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $date, new DateTimeZone('UTC'));

        return false !== $day && $day->format('Y-m-d') === $date ? $day : null;
    }

    private static function anniversary(DateTimeImmutable $day): DateTimeImmutable
    {
        $nextYear = $day->modify('+1 year');

        return '02-29' === $day->format('m-d') ? $nextYear->modify('-1 day') : $nextYear;
    }
}
