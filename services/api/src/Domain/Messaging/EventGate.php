<?php

declare(strict_types=1);

namespace App\Domain\Messaging;

use App\Domain\Messaging\Model\EventState;
use App\Domain\Messaging\Model\EventVerdict;
use App\Entity\Event;
use App\Enum\EventPhase;
use App\Enum\NotificationEventRule;
use DateInterval;
use DateTimeImmutable;

/** Whether a type may go for an event as it is now (sc-104, epic 36 §9). An event that is deleted, or whose organisation is, arrives here deleted, and holds what it would still take for a restore. */
final readonly class EventGate
{
    public const string HOST_MESSAGES_AFTER_END = 'P30D';

    /** Why New message can't send for this event now, as its message's key; null while Messages is open to writing. A Draft can't send yet, and a finished event only for 30 days after it ended; a paused one can, so the host can say why. */
    public static function hostMessagesClosed(Event $event, DateTimeImmutable $now): ?string
    {
        return match (EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
            EventPhase::Draft => 'guest_message.event_draft',
            EventPhase::Finished => $now < ($event->getEndedAt() ?? $event->getEndsAt())->add(new DateInterval(self::HOST_MESSAGES_AFTER_END)) ? null : 'guest_message.event_ended',
            default => null,
        };
    }

    public static function verdict(NotificationEventRule $rule, ?EventState $event, DateTimeImmutable $now): EventVerdict
    {
        if (null === $event) {
            return NotificationEventRule::DeletionNotice === $rule ? EventVerdict::Send : EventVerdict::Cancel;
        }

        if (NotificationEventRule::DeletionNotice === $rule) {
            return EventVerdict::Send;
        }

        $verdict = self::undeleted($rule, $event, $now);

        return $event->deleted && EventVerdict::Cancel !== $verdict ? EventVerdict::Hold : $verdict;
    }

    private static function undeleted(NotificationEventRule $rule, EventState $event, DateTimeImmutable $now): EventVerdict
    {
        return match (EventPhase::of($event->status, $event->startsAt, $event->endsAt, $now)) {
            EventPhase::Draft, EventPhase::Live, EventPhase::HappeningNow => EventVerdict::Send,
            EventPhase::Paused => match ($rule) {
                NotificationEventRule::Automatic, NotificationEventRule::AfterConclusion, NotificationEventRule::ScheduledHostMessage => EventVerdict::Hold,
                default => EventVerdict::Send,
            },
            EventPhase::Finished => match ($rule) {
                NotificationEventRule::Automatic, NotificationEventRule::ScheduledHostMessage => EventVerdict::Cancel,
                NotificationEventRule::AfterConclusion => EventPhase::calledOff($event->endedAt, $event->startsAt) ? EventVerdict::Cancel : EventVerdict::Send,
                NotificationEventRule::HostMessage => $now < ($event->endedAt ?? $event->endsAt)->add(new DateInterval(self::HOST_MESSAGES_AFTER_END))
                    ? EventVerdict::Send
                    : EventVerdict::Cancel,
                default => EventVerdict::Send,
            },
        };
    }
}
