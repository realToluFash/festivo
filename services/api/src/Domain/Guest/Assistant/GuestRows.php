<?php

declare(strict_types=1);

namespace App\Domain\Guest\Assistant;

use App\Domain\Guest\GuestListPages;
use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Http\GuestSerialiser;
use App\Domain\Guest\Model\GuestNeeds;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Enum\GuestReply;
use App\Enum\NeedKind;
use App\Repository\SeatAssignmentRepository;
use Psl\Dict;
use Psl\Vec;

/** An event's list for the assistant, a page at a time as the list is read: hosts and companions alike, each host followed by theirs, removed and erased guests left out (sc-3984). */
final readonly class GuestRows
{
    public function __construct(
        private GuestListPages $guestListPages,
        private GuestNeedsRecord $guestNeedsRecord,
        private SeatAssignmentRepository $seatAssignmentRepository,
    ) {
    }

    /**
     * @param Event $event already reached behind the person's grants
     *
     * @return list<AssistantGuest>
     */
    public function of(Event $event, bool $seating, bool $needs): array
    {
        $rows = [];

        foreach ($this->guestListPages->hosts($event) as ['hosts' => $hosts, 'companions' => $everyCompanion]) {
            $hosts = Vec\filter($hosts, static fn (Guest $host): bool => !$host->isErased());
            $everyCompanion = Vec\filter($everyCompanion, static fn (Guest $companion): bool => !$companion->isErased());
            $people = [...$hosts, ...$everyCompanion];
            $companions = Dict\group_by($everyCompanion, static fn (Guest $companion): string => $companion->getHost()?->getId()->toRfc4122() ?? '');
            $seats = $seating ? Dict\from_entries(Vec\map(
                $this->seatAssignmentRepository->findOfGuests($people),
                static fn (SeatAssignment $assignment): array => [$assignment->getGuest()->getId()->toRfc4122(), GuestSerialiser::seat($assignment)],
            )) : [];
            $codes = $needs ? $this->guestNeedsRecord->of($people) : null;

            foreach ($hosts as $host) {
                $theirs = $companions[$host->getId()->toRfc4122()] ?? [];
                $reply = $host->getReply() ?? GuestReply::NoReply;
                $group = $host->getGroup()?->getName();
                $rows[] = self::row($host, $theirs, $group, $host->isComingWithoutHolder() ? GuestReply::NotComing : $reply, $seats, $codes);

                foreach ($theirs as $companion) {
                    $rows[] = self::row($companion, [], $group, $companion->isNotComingByGuest() ? GuestReply::NotComing : $reply, $seats, $codes);
                }
            }
        }

        return $rows;
    }

    /**
     * @param list<Guest>                                      $companions
     * @param array<string, array{kind: string, name: string}> $seats
     * @param ?array<string, GuestNeeds>                       $codes
     */
    private static function row(Guest $person, array $companions, ?string $group, GuestReply $reply, array $seats, ?array $codes): AssistantGuest
    {
        $id = $person->getId()->toRfc4122();
        $needs = null === $codes ? null : $codes[$id] ?? GuestNeeds::none();

        return new AssistantGuest(
            id: $person->getId(),
            eventId: $person->getEvent()->getId(),
            companions: Vec\map($companions, static fn (Guest $companion) => $companion->getId()),
            group: $group,
            reply: $reply,
            seat: $seats[$id] ?? null,
            needs: null === $needs ? null : Dict\from_entries(Vec\map(NeedKind::cases(), static fn (NeedKind $kind): array => [$kind->field(), $needs->codesOf($kind)])),
        );
    }
}
