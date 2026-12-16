<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\Reading;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Model\OpenTable;
use App\Domain\Seating\Numbers\SeatingNumbers;
use App\Entity\Guest;
use App\Entity\SeatingNote;
use App\Enum\Permission;
use App\Enum\SeatingNoteKind;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What the assistant reads of a seating plan in Seating's context (sc-3993): guests as references only, and of their needs only the two the room answers, to a person who may seat them; and the room in numbers for Overview's (sc-3992). */
final readonly class SeatingLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private SeatingRoster $seatingRoster,
        private SeatingNumbers $seatingNumbers,
    ) {
    }

    /**
     * The room in numbers as its route answers it (sc-103), with its reason when there is no plan (sc-3992).
     *
     * @return array<string, mixed>
     */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/seating-numbers', permission: Permission::SeatingRead, lookedAt: 'assistant.looked_at.seating_numbers')]
    public function readSeatingNumbers(ToolScope $scope, Uuid $eventId): array
    {
        return $this->seatingNumbers->of($this->toolReach->event($scope, $eventId));
    }

    /** Together and Apart notes go only with seating.manage, as the seating notes route shows them (sc-1364). */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/seating-plan', permission: Permission::SeatingRead, lookedAt: 'assistant.looked_at.seating_plan')]
    public function readPlan(ToolScope $scope, Reading $reading, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $roster = $this->seatingRoster->of($event);
        $tables = $roster->tables ?? [];
        $ref = static fn (Guest $guest): string => $reading->references->of($guest->getId(), $eventId);
        $notes = null !== $roster && $this->toolReach->holds($scope, $event, Permission::SeatingManage)
            ? ['together' => self::pairs($roster->notes, SeatingNoteKind::Together, $ref), 'apart' => self::pairs($roster->notes, SeatingNoteKind::Apart, $ref)]
            : [];

        return new ResourceContent([
            'tables' => Vec\map($tables, static fn (OpenTable $one): array => [
                'id' => $one->table->getId()->toRfc4122(),
                'name' => $one->table->getName(),
                'capacity' => $one->table->getSeats(),
                'freeChairs' => Iter\count($one->free),
                'unusableSeats' => Iter\count($one->table->getUnusableSeats()),
                'wheelchairSpaces' => Iter\count($one->table->getWheelchairSpaces()),
                'freeWheelchairSpaces' => Iter\count($one->wheelchair),
                'nearExit' => $one->nearExit,
                'seated' => Vec\map($one->seated, $ref),
            ]),
            ...$notes,
        ], null, ['count' => Iter\count($tables)]);
    }

    /** As Without a seat lists them (sc-4016), each party whole; past what the turn's rows allow, the first parties that fit, never counts, since counts cannot be seated. */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/seating-plan/without-seat', permission: Permission::SeatingRead, lookedAt: 'assistant.looked_at.without_seat')]
    public function readWithoutSeat(ToolScope $scope, Reading $reading, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $roster = $this->seatingRoster->of($event);
        $parties = $roster->parties ?? [];
        $total = Iter\count(Vec\flatten($parties));
        $room = $reading->rowsLeft();
        $sent = [];
        $count = 0;

        foreach ($parties as $party) {
            if ($count + Iter\count($party) > $room) {
                break;
            }

            $sent[] = $party;
            $count += Iter\count($party);
        }

        $reading->takeRows($count);
        $needs = null !== $roster && $this->toolReach->holds($scope, $event, Permission::SeatingManage);
        $ref = static fn (Guest $guest): string => $reading->references->of($guest->getId(), $eventId);

        $guests = Vec\flat_map($sent, static fn (array $party): array => Vec\map($party, static fn (Guest $guest): array => [
            'ref' => $ref($guest),
            'companions' => null === $guest->getHost() || (null !== GuestSeater::householdOf($guest) && $guest === $party[0]) ? Vec\map(Vec\slice($party, 1), $ref) : [],
            'group' => ($guest->getHost() ?? $guest)->getGroup()?->getName(),
            ...$needs ? ['access' => $roster->access[$guest->getId()->toRfc4122()] ?? []] : [],
        ]));

        return $count === $total
            ? new ResourceContent(['guests' => $guests], null, ['count' => $total])
            : new ResourceContent(['guests' => $guests, 'withoutSeat' => $total], 'assistant.looked_at.without_seat_some', ['sent' => $count, 'count' => $total]);
    }

    /**
     * @param list<SeatingNote>       $notes
     * @param callable(Guest): string $ref
     *
     * @return list<array{string, string}>
     */
    private static function pairs(array $notes, SeatingNoteKind $kind, callable $ref): array
    {
        return Vec\map(
            Vec\filter($notes, static fn (SeatingNote $note): bool => $kind === $note->getKind()),
            static fn (SeatingNote $note): array => [$ref($note->getGuest()), $ref($note->getOtherGuest())],
        );
    }
}
