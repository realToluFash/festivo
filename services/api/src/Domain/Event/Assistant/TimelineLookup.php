<?php

declare(strict_types=1);

namespace App\Domain\Event\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Event\Timeline\EventTimeline;
use App\Domain\Event\Timeline\Model\Milestone;
use App\Entity\Event;
use App\Enum\EventStatus;
use App\Enum\MilestoneOwner;
use App\Enum\Permission;
use App\Enum\PermissionArea;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

final readonly class TimelineLookup
{
    public const string OVERDUE = 'overdue';
    public const string NEXT_UP = 'nextUp';
    public const string PASSED = 'passed';
    public const string UPCOMING = 'upcoming';

    public function __construct(
        private ToolReach $toolReach,
        private EventTimeline $eventTimeline,
        private ClockInterface $clock,
    ) {
    }

    /** The dates the timeline shows this person (sc-3624), earliest first, each marked as All dates marks it and with the event's page it lives on, and how many are overdue, so no answer counts them itself; no milestone's note (sc-3992). */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/timeline', permission: Permission::EventsRead, lookedAt: 'assistant.looked_at.timeline')]
    public function readTimeline(ToolScope $scope, Uuid $eventId): ResourceContent
    {
        $event = $this->toolReach->event($scope, $eventId);
        $zone = new DateTimeZone($event->getTimeZone());
        $now = $this->clock->now();
        $ended = EventStatus::Ended === $event->getStatus();
        $milestones = Vec\sort(
            $this->eventTimeline->of($event, $this->toolReach->grants($scope, $event)),
            static fn (Milestone $one, Milestone $other): int => $one->at <=> $other->at,
        );
        $standings = Vec\map($milestones, static fn (Milestone $milestone): string => self::standingOf($milestone, $now, $ended));
        $next = Iter\first_key(Dict\filter($standings, static fn (string $standing): bool => self::PASSED !== $standing));

        return new ResourceContent([
            'timeZone' => $event->getTimeZone(),
            'overdue' => Iter\count(Vec\filter($standings, static fn (string $standing): bool => self::OVERDUE === $standing)),
            'dates' => Vec\map_with_key($milestones, static fn (int $at, Milestone $milestone): array => [
                'at' => $milestone->at->setTimezone($zone)->format(\DATE_ATOM),
                'title' => $milestone->title,
                'owner' => $milestone->owner->value,
                'area' => $milestone->area->value,
                'link' => self::linkOf($event, $milestone->area),
                'mark' => match (true) {
                    self::OVERDUE === $standings[$at] => self::OVERDUE,
                    $next === $at => self::NEXT_UP,
                    default => $standings[$at],
                },
            ]),
        ], null, ['count' => Iter\count($milestones)]);
    }

    /** As All dates reads it: passed once the event has ended for the event's own dates, upcoming until its moment, then overdue only for a "You" date not done. */
    private static function standingOf(Milestone $milestone, DateTimeImmutable $now, bool $ended): string
    {
        return match (true) {
            $ended && PermissionArea::Events === $milestone->area => self::PASSED,
            $milestone->at >= $now => self::UPCOMING,
            MilestoneOwner::You === $milestone->owner && !$milestone->done => self::OVERDUE,
            default => self::PASSED,
        };
    }

    /** The event's page an area lives on, as the sidebar names it; All dates for an area with no page in the event, the event's own dates and vendors among them. */
    private static function linkOf(Event $event, PermissionArea $area): string
    {
        $page = match ($area) {
            PermissionArea::Guests => 'guests',
            PermissionArea::Seating => 'seating',
            PermissionArea::Menu => 'menu',
            PermissionArea::RunOfShow => 'schedule',
            PermissionArea::Staff => 'staff',
            PermissionArea::Messages => 'messages',
            PermissionArea::Reports => 'reports',
            PermissionArea::Budget => 'budget',
            PermissionArea::People => 'people',
            PermissionArea::Service => 'service',
            default => 'dates',
        };

        return '/app/events/' . $event->getId()->toRfc4122() . '/' . $page;
    }
}
