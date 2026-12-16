<?php

declare(strict_types=1);

namespace App\Domain\Guest\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\Reading;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Guest\Headcount\HeadcountCalculator;
use App\Enum\GuestReply;
use App\Enum\NeedKind;
use App\Enum\Permission;
use App\Locale\NeedWords;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

final readonly class GuestLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private GuestRows $guestRows,
        private GuestMapper $guestMapper,
        private HeadcountCalculator $headcountCalculator,
        private NeedWords $needWords,
    ) {
    }

    /** The event's guests as references, as rows while the turn's rows last and as counts after (sc-3984). Seats go with seating.read, as the seating plan's route needs; need codes with guests.manage, as the guest list's do, and only in a context that reads them. */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/guests', permission: Permission::GuestsRead, lookedAt: 'assistant.looked_at.guests')]
    public function readGuests(ToolScope $scope, Reading $reading, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $seating = $this->toolReach->holds($scope, $event, Permission::SeatingRead);
        $needs = $reading->readsNeedCodes && $this->toolReach->holds($scope, $event, Permission::GuestsManage);
        $guests = $this->guestRows->of($event, $seating, $needs);
        $count = ['count' => Iter\count($guests)];

        if ($reading->takeRows(Iter\count($guests))) {
            return new ResourceContent(['guests' => Vec\map($guests, fn (AssistantGuest $guest): array => $this->guestMapper->map($guest, $reading->references, $seating))], null, $count);
        }

        return new ResourceContent(['counts' => self::counts($guests, self::replies($guests), $seating, $needs)], 'assistant.looked_at.guests_counted', $count);
    }

    /** The guests resource's counts at any number of guests and never a row, for an area that needs only numbers (sc-3992), with the replies Overview's Guests card shows: the headcount's, a companion held behind their host counted as Held and never as No reply (Decided, 12 Dec). Seated and unseated go with seating.read, need codes with guests.manage and each beside its words in the turn's language (sc-161862), and the fields left out are named as not shown. */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/guests/counts', permission: Permission::GuestsRead, lookedAt: 'assistant.looked_at.guests_counted')]
    public function readGuestCounts(ToolScope $scope, Reading $reading, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $seating = $this->toolReach->holds($scope, $event, Permission::SeatingRead);
        $needs = $reading->readsNeedCodes && $this->toolReach->holds($scope, $event, Permission::GuestsManage);
        $guests = $this->guestRows->of($event, $seating, $needs);

        $headcount = $this->headcountCalculator->forEvent($event)['counts'];
        $replies = [
            'invited' => $headcount['invited'],
            'coming' => $headcount['accepted'],
            'notComing' => $headcount['declined'],
            'maybe' => $headcount['maybe'],
            'noReply' => $headcount['awaitingReply'],
            'held' => $headcount['held'],
            'notYetInvited' => $headcount['notYetInvited'],
        ];

        $counts = self::counts($guests, $replies, $seating, $needs);

        return new ResourceContent(
            ['counts' => $needs ? [...$counts, 'needWords' => $this->needWords->forCounts($counts, $reading->locale)] : $counts],
            null,
            ['count' => Iter\count($guests)],
            [...$seating ? [] : ['seated', 'unseated'], ...$needs || !$reading->readsNeedCodes ? [] : Vec\map(NeedKind::cases(), static fn (NeedKind $kind): string => $kind->field())],
        );
    }

    /**
     * @param list<AssistantGuest> $guests
     *
     * @return array<string, int>
     */
    private static function replies(array $guests): array
    {
        return Dict\from_entries(Vec\map(GuestReply::cases(), static fn (GuestReply $reply): array => [
            $reply->value,
            Iter\count(Vec\filter($guests, static fn (AssistantGuest $guest): bool => $reply === $guest->reply)),
        ]));
    }

    /**
     * @param list<AssistantGuest> $guests
     * @param array<string, int>   $replies
     *
     * @return array<string, mixed>
     */
    private static function counts(array $guests, array $replies, bool $seating, bool $needs): array
    {
        $byGroup = Dict\count_values(Vec\map($guests, static fn (AssistantGuest $guest): string => $guest->group ?? ''));
        $seated = Iter\count(Vec\filter($guests, static fn (AssistantGuest $guest): bool => null !== $guest->seat));

        return [
            'people' => Iter\count($guests),
            'reply' => $replies,
            'group' => Vec\map_with_key($byGroup, static fn (int|string $group, int $people): array => ['group' => '' === $group ? null : (string) $group, 'people' => $people]),
            ...$seating ? ['seated' => $seated, 'unseated' => Iter\count($guests) - $seated] : [],
            ...$needs ? Dict\from_entries(Vec\map(NeedKind::cases(), static fn (NeedKind $kind): array => [
                $kind->field(),
                (object) Dict\filter(
                    Dict\from_entries(Vec\map($kind->codes(), static fn (string $code): array => [
                        $code,
                        Iter\count(Vec\filter($guests, static fn (AssistantGuest $guest): bool => Iter\contains($guest->needs[$kind->field()] ?? [], $code))),
                    ])),
                    static fn (int $people): bool => $people > 0,
                ),
            ])) : [],
        ];
    }
}
