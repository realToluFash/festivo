<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Domain\Messaging\EventChanges\VenueChange;
use App\Entity\Event;
use App\Entity\GuestMessage;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

final readonly class ChangeLine
{
    public const string DATE = 'date';
    public const string START_TIME = 'startTime';
    public const string VENUE = 'venue';
    public const string VENUE_ADDED = 'venueAdded';
    public const string VENUE_GONE = 'venueGone';
    public const string VENUE_ADDRESS_ADDED = 'venueAddressAdded';
    public const string PAUSED = 'paused';
    public const string RESUMED = 'resumed';
    public const string CALLED_OFF = 'calledOff';
    public const string ENDED_EARLY = 'endedEarly';

    public const string TABLES = 'tables';
    public const string MENU = 'menu';
    public const string LINK = 'link';

    public const array ACTIONS = [self::TABLES, self::MENU, self::LINK];
    public const array FIELDS = [self::DATE, self::START_TIME, self::VENUE, self::VENUE_ADDED, self::VENUE_GONE, self::VENUE_ADDRESS_ADDED];

    /** The kinds that skip quiet hours. */
    public const array EXEMPT = [self::CALLED_OFF, self::ENDED_EARLY];

    public const string EXEMPT_BEFORE_START = '-24 hours';

    public function __construct(
        public string $kind,
        public ToldDetails $was,
        public ToldDetails $is,
        public ?string $detail = null,
        public int $position = 0,
    ) {
    }

    public function positionKind(): string
    {
        return match ($this->kind) {
            self::VENUE_ADDED, self::VENUE_GONE, self::VENUE_ADDRESS_ADDED => self::VENUE,
            default => $this->kind,
        };
    }

    /** @return list<self> in UntoldChanges::KINDS order */
    public static function between(ToldDetails $was, ToldDetails $is): array
    {
        $state = self::stateKind($was->state, $is->state);

        $lines = [];

        if ($was->firstDay !== $is->firstDay || $was->lastDay !== $is->lastDay) {
            $lines[] = new self(self::DATE, $was, $is);
        }

        if ($was->startTime !== $is->startTime) {
            $lines[] = new self(self::START_TIME, $was, $is);
        }

        $venue = self::venueKind($was, $is);

        if (null !== $venue) {
            $lines[] = new self($venue, $was, $is);
        }

        if (null !== $state) {
            $lines[] = new self($state, $was, $is);
        }

        return $lines;
    }

    public function sameAs(?ToldDetails $dismissed, ToldDetails $current): bool
    {
        if (null === $dismissed) {
            return false;
        }

        return match ($this->kind) {
            self::DATE => $dismissed->firstDay === $current->firstDay && $dismissed->lastDay === $current->lastDay,
            self::START_TIME => $dismissed->startTime === $current->startTime,
            self::VENUE, self::VENUE_ADDED, self::VENUE_GONE, self::VENUE_ADDRESS_ADDED => $dismissed->venueName === $current->venueName && $dismissed->venueAddress === $current->venueAddress,
            default => $dismissed->state === $current->state,
        };
    }

    public function isExempt(): bool
    {
        return Iter\contains(self::EXEMPT, $this->kind);
    }

    /** @param list<self> $lines */
    public static function goesAtOnce(array $lines, Event $event, DateTimeImmutable $now): bool
    {
        if ([] === $lines) {
            return false;
        }

        return Iter\any($lines, static fn (self $line): bool => $line->isExempt())
            || $now >= $event->getStartsAt()->modify(self::EXEMPT_BEFORE_START);
    }

    /**
     * @param array<string, list<self>> $byGuest
     *
     * @return list<string> the guests whose texts go at once
     */
    public static function atOnce(array $byGuest, Event $event, DateTimeImmutable $now): array
    {
        return Vec\keys(Dict\filter($byGuest, static fn (array $lines): bool => self::goesAtOnce($lines, $event, $now)));
    }

    /** @return array{kind: string, was: array<string, ?string>, is: array<string, ?string>, detail: ?string, position: int} */
    public function toArray(): array
    {
        return ['kind' => $this->kind, 'was' => $this->was->toArray(), 'is' => $this->is->toArray(), 'detail' => $this->detail, 'position' => $this->position];
    }

    /** @return list<self> what a change message told one guest */
    public static function toldBy(GuestMessage $message, string $guestId): array
    {
        $lines = $message->getChangeDetails()[$guestId] ?? [];

        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($lines), self::fromArray(...));
    }

    /** @return list<string> every kind a change message told anyone, in UntoldChanges::KINDS order */
    public static function kindsOf(GuestMessage $message): array
    {
        $told = [];

        foreach (Type\dict(Type\string(), Type\vec(Type\shape(['kind' => Type\string()], true)))->coerce($message->getChangeDetails() ?? []) as $lines) {
            foreach ($lines as $line) {
                $told[$line['kind']] = true;
            }
        }

        return Vec\filter(UntoldChanges::KINDS, static fn (string $kind): bool => isset($told[$kind]));
    }

    /** @param array<array-key, mixed> $stored */
    public static function fromArray(array $stored): self
    {
        $line = Type\shape(['kind' => Type\string(), 'was' => Type\dict(Type\string(), Type\mixed()), 'is' => Type\dict(Type\string(), Type\mixed()), 'detail' => Type\optional(Type\nullable(Type\string())), 'position' => Type\optional(Type\int())])->coerce($stored);

        return new self($line['kind'], ToldDetails::fromArray($line['was']), ToldDetails::fromArray($line['is']), $line['detail'] ?? null, $line['position'] ?? 0);
    }

    private static function venueKind(ToldDetails $was, ToldDetails $is): ?string
    {
        [$old, $new, $key] = VenueChange::sides($was->venue(), $is->venue());

        return match (true) {
            $old === $new, VenueChange::ADDRESS_REMOVED === $key => null,
            VenueChange::ADDED === $key => self::VENUE_ADDED,
            VenueChange::REMOVED === $key => self::VENUE_GONE,
            VenueChange::ADDRESS_ADDED === $key => self::VENUE_ADDRESS_ADDED,
            default => self::VENUE,
        };
    }

    private static function stateKind(string $was, string $is): ?string
    {
        return match (true) {
            $was === $is => null,
            ToldDetails::CALLED_OFF === $is => self::CALLED_OFF,
            ToldDetails::ENDED_EARLY === $is && ToldDetails::CALLED_OFF !== $was => self::ENDED_EARLY,
            ToldDetails::PAUSED === $is && ToldDetails::LIVE === $was => self::PAUSED,
            ToldDetails::LIVE === $is && ToldDetails::PAUSED === $was => self::RESUMED,
            default => null,
        };
    }
}
