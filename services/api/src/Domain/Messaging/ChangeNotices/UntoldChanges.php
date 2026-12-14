<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Entity\Event;
use App\Enum\GuestReply;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;

/** What guests have not been told (sc-4330): what each was last told against the event as it is, less what the hosts dismissed. */
final readonly class UntoldChanges
{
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
    ];

    public function __construct(
        private Connection $connection,
        private GuestTold $guestTold,
    ) {
    }

    /** @return array<string, list<ChangeLine>> each guest with something untold, and their lines in KINDS order */
    public function byGuest(Event $event): array
    {
        $eventId = $event->getId()->toRfc4122();
        $current = ToldDetails::of($event);
        $dismissed = $this->guestTold->dismissed($eventId);
        $told = $this->guestTold->of($eventId);
        $byGuest = [];

        foreach ($this->invited($eventId) as $guestId => $notComing) {
            $was = $told[$guestId] ?? $current;
            $lines = Vec\filter(
                ChangeLine::between($was, $current),
                static fn (ChangeLine $line): bool => !$line->sameAs($dismissed, $current) && (!$notComing || ChangeLine::CALLED_OFF === $line->kind),
            );

            if ([] !== $lines) {
                $byGuest[$guestId] = $lines;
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

        foreach ($byGuest as $lines) {
            foreach ($lines as $line) {
                $counts[$line->kind] = ($counts[$line->kind] ?? 0) + 1;
            }
        }

        return Vec\filter_nulls(Vec\map(self::KINDS, static fn (string $kind): ?array => isset($counts[$kind]) ? ['kind' => $kind, 'guests' => $counts[$kind]] : null));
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
