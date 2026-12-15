<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Entity\Event;
use App\Enum\GuestReply;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;

/** What guests have not been told (sc-4330): what each was last told against the event as it is, less what the hosts dismissed. */
final readonly class UntoldChanges
{
    /** @var list<string> */
    public const array KINDS = [
        ChangeLine::DATE,
        ChangeLine::START_TIME,
        ChangeLine::VENUE,
        ChangeLine::VENUE_ADDED,
        ChangeLine::VENUE_GONE,
        ChangeLine::VENUE_ADDRESS_ADDED,
        ChangeLine::PAUSED,
        ChangeLine::RESUMED,
        ChangeLine::CALLED_OFF,
        ChangeLine::ENDED_EARLY,
        ...ChangeLine::ACTIONS,
    ];

    public function __construct(
        private Connection $connection,
        private GuestTold $guestTold,
        private PendingNotices $pendingNotices,
    ) {
    }

    /** @return array<string, list<ChangeLine>> */
    public function byGuest(Event $event, ?string $kind = null, ?string $onlyGuest = null, ?string $noticeId = null): array
    {
        $eventId = $event->getId()->toRfc4122();
        $current = ToldDetails::of($event);
        $dismissed = $this->guestTold->dismissed($eventId);
        $told = $this->guestTold->of($eventId);
        $positions = $this->guestTold->positions($eventId);
        $pending = $this->pendingNotices->byGuest($event, $current);
        $byGuest = [];

        foreach ($this->invited($eventId) as $guestId => $notComing) {
            if (null !== $onlyGuest && $onlyGuest !== $guestId) {
                continue;
            }

            $was = $told[$guestId] ?? $current;
            $lines = Vec\filter(
                ChangeLine::between($was, $current),
                static fn (ChangeLine $line): bool => !$line->sameAs($dismissed, $current) && (!$notComing || ChangeLine::CALLED_OFF === $line->kind),
            );
            $lines = Vec\map($lines, static fn (ChangeLine $line): ChangeLine => new ChangeLine($line->kind, $line->was, $line->is, position: $positions[$line->positionKind()] ?? 0));

            foreach ($pending[$guestId] ?? [] as $line) {
                if (!$notComing || ChangeLine::LINK === $line->kind) {
                    $lines[] = $line;
                }
            }

            if (null !== $kind) {
                $lines = Vec\filter($lines, static fn (ChangeLine $line): bool => $line->kind === $kind && (null === $noticeId || $line->detail === $noticeId));
            }

            if ([] !== $lines) {
                $byGuest[$guestId] = self::mixed(Vec\map($lines, static fn (ChangeLine $line): string => $line->kind))
                    ? Vec\sort_by($lines, static fn (ChangeLine $line): int => $line->position)
                    : $lines;
            }
        }

        return $byGuest;
    }

    /** @return list<ChangeLine> what one guest has not been told */
    public function forGuest(Event $event, string $guestId): array
    {
        return $this->byGuest($event)[$guestId] ?? [];
    }

    /**
     * @param array<string, list<ChangeLine>> $byGuest
     *
     * @return list<array{kind: string, guests: int}> the banner's items, each with how many guests it goes to
     */
    public static function items(array $byGuest): array
    {
        $counts = [];
        $positions = [];

        foreach ($byGuest as $lines) {
            $kindsForGuest = [];
            foreach ($lines as $line) {
                $kindsForGuest[$line->kind] = true;
                $positions[$line->kind] = Math\minva($positions[$line->kind] ?? $line->position, $line->position);
            }
            foreach (Vec\keys($kindsForGuest) as $kind) {
                $counts[$kind] = ($counts[$kind] ?? 0) + 1;
            }
        }

        $kinds = Vec\filter(self::KINDS, static fn (string $kind): bool => isset($counts[$kind]));
        $guests = Iter\count($byGuest);
        if (self::mixed($kinds) || Iter\any($counts, static fn (int $count): bool => $count < $guests)) {
            $kinds = Vec\sort_by($kinds, static fn (string $kind): int => $positions[$kind]);
        }

        return Vec\map($kinds, static fn (string $kind): array => ['kind' => $kind, 'guests' => $counts[$kind]]);
    }

    /**
     * @param array<string, list<ChangeLine>> $byGuest
     *
     * @return list<array{kind: string, guests: int, name?: string}>
     */
    public function itemsWithNames(array $byGuest): array
    {
        $items = self::items($byGuest);
        if (1 >= Iter\count($byGuest)) {
            return $items;
        }

        foreach ($items as $index => $item) {
            if (ChangeLine::LINK !== $item['kind'] || 1 !== $item['guests']) {
                continue;
            }

            $recipients = Dict\filter($byGuest, static fn (array $lines): bool => Iter\any($lines, static fn (ChangeLine $line): bool => ChangeLine::LINK === $line->kind));
            $name = $this->connection->fetchOne(
                'SELECT full_name FROM guests WHERE id = :id AND removed_at IS NULL AND erased_at IS NULL',
                ['id' => Vec\keys($recipients)[0]],
            );
            if (Type\string()->matches($name)) {
                $items[$index]['name'] = $name;
            }

            break;
        }

        return $items;
    }

    /** @param list<string> $kinds */
    private static function mixed(array $kinds): bool
    {
        return Iter\count($kinds) > 1 && Iter\any($kinds, static fn (string $kind): bool => !Iter\contains(ChangeLine::FIELDS, $kind));
    }

    /** @return array<string, bool> every invited guest still on the list, and whether they said Not coming */
    private function invited(string $eventId): array
    {
        return Dict\pull(
            $this->connection->fetchAllAssociative(
                'SELECT id, reply FROM guests WHERE event_id = :event AND invited_at IS NOT NULL AND removed_at IS NULL ORDER BY id',
                ['event' => $eventId],
            ),
            static fn (array $row): bool => GuestReply::NotComing->value === $row['reply'],
            static fn (array $row): string => Type\string()->coerce($row['id']),
        );
    }
}
