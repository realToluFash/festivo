<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Entity\Event;
use App\Enum\EventStatus;
use DateInterval;
use DateTimeZone;
use Psl\Str;
use Psl\Type;

/** What a guest relies on of an event (sc-4330): its days, its start, its venue and whether it goes ahead, on the event's own clock. */
final readonly class ToldDetails
{
    public const string LIVE = 'live';
    public const string PAUSED = 'paused';
    public const string CALLED_OFF = 'calledOff';
    public const string ENDED_EARLY = 'endedEarly';
    public const string ENDED = 'ended';

    public function __construct(
        public string $firstDay,
        public string $lastDay,
        public string $startTime,
        public ?string $venueName,
        public ?string $venueAddress,
        public string $state,
    ) {
    }

    /** An end at the first instant of a day, midnight unless the clocks skip it, belongs to the day before, as `dayCount` counts it; an event ended on a day before its last ended early. */
    public static function of(Event $event): self
    {
        $zone = new DateTimeZone($event->getTimeZone());
        $starts = $event->getStartsAt()->setTimezone($zone);
        $ends = $event->getEndsAt()->setTimezone($zone);
        $ends = $ends > $starts && $ends->getTimestamp() === $ends->setTime(0, 0)->getTimestamp() ? $ends->sub(new DateInterval('P1D')) : $ends;
        $lastDay = $ends->setTime(0, 0) > $starts->setTime(0, 0) ? $ends->format('Y-m-d') : $starts->format('Y-m-d');

        return new self($starts->format('Y-m-d'), $lastDay, $starts->format('H:i'), self::blankless($event->getVenueName()), self::blankless($event->getVenueAddress()), self::stateOf($event, $lastDay, $zone));
    }

    /** @param array<array-key, mixed> $stored */
    public static function fromArray(array $stored): self
    {
        $told = Type\shape([
            'firstDay' => Type\string(),
            'lastDay' => Type\string(),
            'startTime' => Type\string(),
            'venueName' => Type\nullable(Type\string()),
            'venueAddress' => Type\nullable(Type\string()),
            'state' => Type\string(),
        ])->coerce($stored);

        return new self($told['firstDay'], $told['lastDay'], $told['startTime'], $told['venueName'], $told['venueAddress'], $told['state']);
    }

    /** @return array{firstDay: string, lastDay: string, startTime: string, venueName: ?string, venueAddress: ?string, state: string} */
    public function toArray(): array
    {
        return [
            'firstDay' => $this->firstDay,
            'lastDay' => $this->lastDay,
            'startTime' => $this->startTime,
            'venueName' => $this->venueName,
            'venueAddress' => $this->venueAddress,
            'state' => $this->state,
        ];
    }

    public function withState(string $state): self
    {
        return new self($this->firstDay, $this->lastDay, $this->startTime, $this->venueName, $this->venueAddress, $state);
    }

    /** @return array{name: ?string, address: ?string} */
    public function venue(): array
    {
        return ['name' => $this->venueName, 'address' => $this->venueAddress];
    }

    public function isMultiDay(): bool
    {
        return $this->firstDay !== $this->lastDay;
    }

    private static function stateOf(Event $event, string $lastDay, DateTimeZone $zone): string
    {
        $endedAt = $event->getEndedAt();

        return match (true) {
            EventStatus::Paused === $event->getStatus() => self::PAUSED,
            EventStatus::Ended !== $event->getStatus() || null === $endedAt => self::LIVE,
            $endedAt < $event->getStartsAt() => self::CALLED_OFF,
            $endedAt->setTimezone($zone)->format('Y-m-d') < $lastDay => self::ENDED_EARLY,
            default => self::ENDED,
        };
    }

    private static function blankless(?string $value): ?string
    {
        return null === $value || '' === Str\trim($value) ? null : $value;
    }
}
