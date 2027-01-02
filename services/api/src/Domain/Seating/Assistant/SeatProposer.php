<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\AI\Reference\ReferenceBook;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Seating\Model\OpenTable;
use App\Entity\Guest;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\SeatingNoteKind;
use App\Enum\ToolAccess;
use App\Http\Exception\ApiException;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The assistant's seat proposal (sc-3993). The model names a table and the guests for it; the server picks their chairs and takes out every party a rule Auto-seat never breaks would break (sc-4019), whole, each with its reason. Together notes and groups are the model's to try. Every guest a part or a left-out party names is in `about.guests` by its reference, companions the model never named included, so the client can seat a whole party. */
#[ToolContext(AssistantContext::Seating)]
final readonly class SeatProposer
{
    public const string OVER_CAPACITY = 'assistant.left_out.seating.over_capacity';
    public const string PARTY_SPLIT = 'assistant.left_out.seating.party_split';
    public const string PARTLY_SEATED = 'assistant.left_out.seating.partly_seated';
    public const string APART = 'assistant.left_out.seating.apart';
    public const string NEAR_EXIT = 'assistant.left_out.seating.near_exit';
    public const string WHEELCHAIR = 'assistant.left_out.seating.wheelchair';
    public const string ALREADY_SEATED = 'assistant.left_out.seating.already_seated';
    public const string NOT_COMING = 'assistant.left_out.seating.not_coming';

    public function __construct(
        private ToolReach $toolReach,
        private SeatingRoster $seatingRoster,
    ) {
    }

    /** Offered only to someone who could seat the guests it would propose: on an event with someone coming without a seat, and no Auto-seat proposal, so a proposal that could not happen is never charged. */
    public function hasSomeoneToSeat(ToolScope $scope): bool
    {
        if (null === $scope->eventId) {
            return false;
        }

        try {
            $roster = $this->seatingRoster->of($this->toolReach->event($scope->running(Permission::SeatingManage), $scope->eventId));
        } catch (ApiException $e) {
            if (ErrorCode::NotFound !== $e->errorCode) {
                throw $e;
            }

            return false;
        }

        return null !== $roster && [] !== $roster->parties && [] !== $roster->tables && !$roster->autoSeatProposes;
    }

    /**
     * @param list<mixed> $tables
     * @param list<mixed> $notPlaced
     */
    #[AssistantTool(
        name: 'propose_seats',
        description: 'Proposes seats for guests who are coming and have no seat: for each table, by its id from the seating plan, the guests to seat there by their references and why in one sentence; and the guests not placed, with the reason. Nothing is seated until the organiser accepts a table.',
        access: ToolAccess::Propose,
        permission: Permission::SeatingManage,
        proposes: [
            'eventId' => ProposalField::EventId,
            'tableId' => ProposalField::Text,
            'seat' => ProposalField::Number,
            'guest' => ProposalField::Text,
            'why' => ProposalField::Text,
            'stamp' => ProposalField::Text,
        ],
        offeredWhen: 'hasSomeoneToSeat',
    )]
    public function proposeSeats(
        ToolScope $scope,
        ReferenceBook $references,
        #[ToolArgument('The event’s id.')]
        Uuid $eventId,
        #[ToolArgument('Each table the plan seats guests at.', items: [
            'type' => 'object',
            'properties' => [
                'tableId' => ['type' => 'string', 'description' => 'The table’s id from the seating plan.'],
                'why' => ['type' => 'string', 'description' => 'Why these guests at this table, in one sentence in the organiser’s language.'],
                'guests' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'The references of the guests to seat there.'],
            ],
            'required' => ['tableId', 'why', 'guests'],
        ])]
        array $tables,
        #[ToolArgument('The guests the plan leaves out, a party at a time, with the reason in a few words in the organiser’s language.', items: [
            'type' => 'object',
            'properties' => [
                'guests' => ['type' => 'array', 'items' => ['type' => 'string']],
                'reason' => ['type' => 'string'],
            ],
            'required' => ['guests', 'reason'],
        ])]
        array $notPlaced = [],
    ): Proposal {
        $event = $this->toolReach->event($scope, $eventId);
        $roster = $this->seatingRoster->of($event);
        $leftOut = [];
        $out = static function (array $guests, ?string $tableId, string $reason) use (&$leftOut): void {
            $leftOut[] = ['part' => ['guests' => $guests, 'tableId' => $tableId], 'reason' => $reason];
        };

        if (null === $roster) {
            foreach ($tables as $one) {
                $out(self::refsOf($one), self::tableIdOf($one), ProposalChecker::OUT_OF_REACH);
            }

            return new Proposal([], $leftOut);
        }

        $tableOf = Dict\from_entries(Vec\map($roster->tables, static fn (OpenTable $one): array => [$one->table->getId()->toRfc4122(), $one]));
        $partyOf = [];

        foreach ($roster->parties as $at => $party) {
            foreach ($party as $guest) {
                $partyOf[$guest->getId()->toRfc4122()] = $at;
            }
        }

        $guestById = Dict\from_entries(Vec\flat_map($roster->parties, static fn (array $party): array => Vec\map($party, static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest])));

        /** @var array<int, array<string, list<string>>> $named party => table id => the ids the model put there */
        $named = [];
        $whyOf = [];
        $refOf = [];

        foreach ($tables as $one) {
            $shape = Type\shape(['tableId' => Type\string(), 'why' => Type\string(), 'guests' => Type\vec(Type\string())], allowUnknownFields: true);

            if (!$shape->matches($one)) {
                $out(self::refsOf($one), self::tableIdOf($one), ProposalChecker::INCOMPLETE);

                continue;
            }

            if (!Iter\contains_key($tableOf, $one['tableId'])) {
                $out($one['guests'], $one['tableId'], ProposalChecker::OUT_OF_REACH);

                continue;
            }

            $whyOf[$one['tableId']] = $one['why'];

            foreach (Vec\unique($one['guests']) as $reference) {
                $guestId = $references->guestOf($reference)?->toRfc4122();

                if (null !== $guestId && Iter\contains_key($partyOf, $guestId)) {
                    $named[$partyOf[$guestId]][$one['tableId']][] = $guestId;
                    $refOf[$guestId] = $reference;

                    continue;
                }

                $out([$reference], $one['tableId'], self::whyNotWaiting($roster, $guestId));
            }
        }

        /** @var array<string, array{guestId: string, name: string}> $guests */
        $guests = [];
        $ref = static function (Guest $guest) use ($refOf, &$guests, $references, $eventId): string {
            $id = $guest->getId()->toRfc4122();
            $reference = $refOf[$id] ?? $references->of($guest->getId(), $eventId);
            $guests[$reference] = ['guestId' => $id, 'name' => $guest->getFullName() ?? ''];

            return $reference;
        };
        /** @var array<string, list<list<Guest>>> $placing table id => its parties, in the order the plan named them */
        $placing = [];

        foreach ($named as $at => $where) {
            $party = $roster->parties[$at];
            $guestsNamed = Vec\map(Vec\flatten(Vec\values($where)), static fn (string $id): Guest => $guestById[$id]);

            if (Iter\count($where) > 1) {
                foreach ($where as $tableId => $ids) {
                    $out(Vec\map($ids, static fn (string $id): string => $ref($guestById[$id])), $tableId, self::PARTY_SPLIT);
                }

                continue;
            }

            $tableId = Vec\keys($where)[0];

            if (Iter\count($guestsNamed) !== Iter\count($party)) {
                $out(Vec\map($guestsNamed, $ref), $tableId, self::PARTLY_SEATED);

                continue;
            }

            $placing[$tableId][] = $party;
        }

        $parts = [];

        foreach ($roster->tables as $one) {
            $tableId = $one->table->getId()->toRfc4122();
            $free = $one->free;
            $wheelchair = $one->wheelchair;
            $there = Vec\map($one->seated, static fn (Guest $guest): string => $guest->getId()->toRfc4122());

            foreach ($placing[$tableId] ?? [] as $party) {
                $ids = Vec\map($party, static fn (Guest $guest): string => $guest->getId()->toRfc4122());
                $needing = static fn (string $code): array => Vec\filter($ids, static fn (string $id): bool => Iter\contains($roster->access[$id] ?? [], $code));
                $reason = match (true) {
                    self::keptApart($roster, $ids, $there) => self::APART,
                    [] !== $needing('near_exit') && !$one->nearExit => self::NEAR_EXIT,
                    Iter\count($needing('wheelchair_space')) > Iter\count($wheelchair) => self::WHEELCHAIR,
                    Iter\count($party) > Iter\count($free) => self::OVER_CAPACITY,
                    default => null,
                };

                if (null !== $reason) {
                    $out(Vec\map($party, $ref), $tableId, $reason);

                    continue;
                }

                foreach ($party as $guest) {
                    $id = $guest->getId()->toRfc4122();
                    $needsSpace = Iter\contains($roster->access[$id] ?? [], 'wheelchair_space');
                    $plain = Vec\filter($free, static fn (int $seat): bool => !Iter\contains($wheelchair, $seat));
                    $chair = $needsSpace ? $wheelchair[0] : ($plain[0] ?? $free[0]);
                    $free = Vec\filter($free, static fn (int $seat): bool => $seat !== $chair);
                    $wheelchair = Vec\filter($wheelchair, static fn (int $seat): bool => $seat !== $chair);
                    $there[] = $id;
                    $parts[] = [
                        'eventId' => $eventId->toRfc4122(),
                        'tableId' => $tableId,
                        'seat' => $chair,
                        'guest' => $ref($guest),
                        'why' => $whyOf[$tableId] ?? '',
                        'stamp' => $one->stamp,
                    ];
                }
            }
        }

        return new Proposal($parts, $leftOut, ['guests' => $guests]);
    }

    /**
     * @param list<string> $party
     * @param list<string> $there
     */
    private static function keptApart(Roster $roster, array $party, array $there): bool
    {
        foreach ($roster->notes as $note) {
            if (SeatingNoteKind::Apart !== $note->getKind()) {
                continue;
            }

            $one = $note->getGuest()->getId()->toRfc4122();
            $other = $note->getOtherGuest()->getId()->toRfc4122();

            if ((Iter\contains($party, $one) && Iter\contains($there, $other)) || (Iter\contains($party, $other) && Iter\contains($there, $one))) {
                return true;
            }
        }

        return false;
    }

    private static function whyNotWaiting(Roster $roster, ?string $guestId): string
    {
        return match (true) {
            null === $guestId || !Iter\contains($roster->onList, $guestId) => ProposalChecker::OUT_OF_REACH,
            Iter\contains($roster->seated, $guestId) => self::ALREADY_SEATED,
            default => self::NOT_COMING,
        };
    }

    /** @return list<string> */
    private static function refsOf(mixed $one): array
    {
        $guests = \is_array($one) ? $one['guests'] ?? [] : [];

        return \is_array($guests) ? Vec\filter_nulls(Vec\map(Vec\values($guests), static fn (mixed $guest): ?string => \is_string($guest) ? $guest : null)) : [];
    }

    private static function tableIdOf(mixed $one): ?string
    {
        $tableId = \is_array($one) ? $one['tableId'] ?? null : null;

        return \is_string($tableId) ? $tableId : null;
    }
}
