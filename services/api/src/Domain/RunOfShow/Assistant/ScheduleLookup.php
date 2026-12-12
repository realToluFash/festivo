<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\RunOfShow\Http\ScheduleSerialiser;
use App\Entity\ScheduleItem;
use App\Enum\Permission;
use App\Repository\ScheduleItemRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

final readonly class ScheduleLookup
{
    /** Never the Note for the owner, which no running order needs (sc-3995, GDPR Art. 5(1)(c)). An owner who is a guest reaches the model as their reference, as every name in a resource does. */
    private const array FIELDS = ['id', 'version', 'startsAt', 'lengthMinutes', 'title', 'place', 'ownerName', 'ownerRole', 'fixedTime', 'showToGuests'];

    public function __construct(
        private ToolReach $toolReach,
        private ScheduleItemRepository $scheduleItemRepository,
        private ScheduleSerialiser $scheduleSerialiser,
    ) {
    }

    /** The event's items as `GET /api/events/{eventId}/schedule` shows them, starts in the event's time zone (sc-3995). */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/schedule', permission: Permission::RunOfShowRead, lookedAt: 'assistant.looked_at.schedule')]
    public function readSchedule(ToolScope $scope, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $items = Vec\map(
            $this->scheduleItemRepository->findOnEvent($event),
            fn (ScheduleItem $item): array => Dict\select_keys($this->scheduleSerialiser->item($item), self::FIELDS),
        );

        return new ResourceContent(['timeZone' => $event->getTimeZone(), 'items' => $items], null, ['count' => Iter\count($items)]);
    }
}
