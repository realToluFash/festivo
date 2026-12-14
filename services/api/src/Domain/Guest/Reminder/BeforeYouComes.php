<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Audit\Auditor;
use App\Domain\Event\Interfaces\EventDatesMovedInterface;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\EventStatus;
use App\Enum\GuestConditionType;
use App\Enum\GuestReply;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Before you come (sc-4329): the day's send planned again whenever the event's dates, its state or a switch change, a late Coming's own send, and the row in the Automatic messages card. */
final readonly class BeforeYouComes implements EventDatesMovedInterface
{
    public const string SWITCHED = 'guests.before_you_come_switched';

    public const string TEXTS_SWITCHED = 'guests.before_you_come_texts_switched';

    public const string ROW = 'beforeYouCome';

    public const string AT = '10:00';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private GuestReach $guestReach,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** A text already queued keeps the start it was queued for unless told: one still waiting lapses at the new start. */
    public function datesMoved(Event $event): void
    {
        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET send_by = :sendBy WHERE event_id = :event AND type = :type AND status = :pending',
            [
                'sendBy' => BeforeYouCome::lapsesAt($event->getStartsAt())->setTimezone(new DateTimeZone('UTC')),
                'event' => $event->getId()->toRfc4122(),
                'type' => BeforeYouCome::NAME,
                'pending' => NotificationDeliveryStatus::Pending->value,
            ],
            ['sendBy' => Types::DATETIME_IMMUTABLE],
        );
        $this->plan($event);
    }

    /** In the caller's transaction. The day's send is planned while it is ahead; once its time has passed before it went, it goes at once if the event has not started. */
    public function plan(Event $event): void
    {
        $key = BeforeYouCome::key($event, BeforeYouCome::DAY);

        if (!$this->live($event) || !$event->sendsBeforeYouCome() || $this->dayWent($event)) {
            if (!$this->live($event) || !$event->sendsBeforeYouCome()) {
                $this->cancelWaiting($event);
            }

            return;
        }

        $day = self::day($event);
        $now = $this->clock->now();
        $due = self::trigger($day)->dueAt(EventTimes::of($event));
        $trigger = $due > $now ? self::trigger($day) : Trigger::at($now);

        $this->notificationScheduler->schedule(
            BeforeYouCome::NAME,
            $key,
            $event->getId()->toRfc4122() . ':' . $day,
            $trigger,
            GuestAudienceResolver::audience($event->getId(), GuestMessage::CONDITIONS, [], [['type' => GuestConditionType::Coming->value]]),
            ['eventId' => $event->getId()->toRfc4122(), 'kind' => BeforeYouCome::DAY, 'day' => $day],
            $event,
        );
    }

    public function cameLate(Guest $guest): void
    {
        $event = $guest->getEvent();

        if (GuestReply::Coming !== $guest->getReply() || null !== $guest->getHost() || !$this->live($event) || !$event->sendsBeforeYouCome() || !$this->dayWent($event)) {
            return;
        }

        $id = $guest->getId()->toRfc4122();
        $this->notificationScheduler->schedule(
            BeforeYouCome::NAME,
            BeforeYouCome::key($event, BeforeYouCome::LATE, $id),
            $event->getId()->toRfc4122() . ':' . BeforeYouCome::LATE . ':' . $id,
            Trigger::at($this->clock->now()),
            GuestAudienceResolver::audience($event->getId(), GuestMessage::CHOSEN, [$id]),
            ['eventId' => $event->getId()->toRfc4122(), 'kind' => BeforeYouCome::LATE, 'guestId' => $id],
            $event,
        );
    }

    public function switch(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            $this->refuseDraft($event);

            if ($event->sendsBeforeYouCome() === $on) {
                return;
            }

            $event->setBeforeYouCome($on);
            $this->auditor->record(self::SWITCHED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['beforeYouCome' => [!$on, $on]]);
            $this->entityManager->flush();
            $this->plan($event);
        });
    }

    /** Off, its texts still waiting are cancelled and nothing is set aside for them. On after the day's send, the guests it left out for want of an email address are texted. */
    public function switchTexts(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            $this->refuseDraft($event);

            if ($event->textsBeforeYouCome() === $on) {
                return;
            }

            $event->setBeforeYouComeTexts($on);
            $this->auditor->record(self::TEXTS_SWITCHED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['beforeYouComeTexts' => [!$on, $on]]);
            $this->entityManager->flush();

            if (!$on) {
                $this->notificationScheduler->cancel(BeforeYouCome::key($event, BeforeYouCome::TEXTS));
                $this->cancelPendingTexts($event);

                return;
            }

            if ($this->live($event) && $event->sendsBeforeYouCome() && $this->dayWent($event) && [] !== $this->noEmail($event)) {
                $this->notificationScheduler->schedule(
                    BeforeYouCome::NAME,
                    BeforeYouCome::key($event, BeforeYouCome::TEXTS),
                    $event->getId()->toRfc4122() . ':' . BeforeYouCome::TEXTS,
                    Trigger::at($this->clock->now()),
                    GuestAudienceResolver::audience($event->getId(), GuestMessage::CONDITIONS, [], [['type' => GuestConditionType::Coming->value]]),
                    ['eventId' => $event->getId()->toRfc4122(), 'kind' => BeforeYouCome::TEXTS],
                    $event,
                );
            }
        });
    }

    /** @return array<string, mixed> */
    public function row(Event $event): array
    {
        $published = EventStatus::Draft !== $event->getStatus();
        $on = $published && $event->sendsBeforeYouCome();
        $sent = $this->dayWent($event) ? $this->sentOn($event) : null;
        $reachable = $on && null === $sent ? $this->reachable($event) : 0;
        $waiting = $on && null !== $sent && $this->live($event) ? $this->waitingAfterSend($event) : $reachable;

        return [
            'key' => self::ROW,
            'on' => $on,
            'available' => $published,
            'texts' => $event->textsBeforeYouCome(),
            'time' => self::AT,
            'next' => $on && null === $sent && $this->live($event) ? ['date' => self::day($event), 'count' => $reachable] : null,
            'sent' => $sent,
            'waiting' => $waiting,
        ];
    }

    public static function day(Event $event): string
    {
        return $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->modify('-1 day')->format('Y-m-d');
    }

    public static function trigger(string $day): Trigger
    {
        return Trigger::relativeTo($day, 'PT0S', self::AT);
    }

    private function reachable(Event $event): int
    {
        $coming = GuestAudienceResolver::audience($event->getId(), GuestMessage::CONDITIONS, [], [['type' => GuestConditionType::Coming->value]]);
        $emails = $this->guestReach->plan($event, $coming);
        $byEmail = Vec\filter($emails, static fn (PlannedDelivery $email): bool => null === $email->notSent);

        if (!$event->textsBeforeYouCome()) {
            return Iter\count($byEmail);
        }

        $reached = Dict\from_entries(Vec\map($byEmail, static fn (PlannedDelivery $email): array => [$email->recipientId->toRfc4122(), true]));

        foreach ($this->guestReach->texts($event, $emails) as $text) {
            if (null === $text->notSent) {
                $reached[$text->recipientId->toRfc4122()] = true;
            }
        }

        return Iter\count($reached);
    }

    /** @return list<string> Coming guests with no email address on file */
    public function noEmail(Event $event): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT id FROM guests
                WHERE event_id = :event AND host_id IS NULL AND removed_at IS NULL AND erased_at IS NULL
                  AND reply = :coming AND (email IS NULL OR email = '')
                SQL,
            ['event' => $event->getId()->toRfc4122(), 'coming' => GuestReply::Coming->value],
        ));
    }

    /** @return ?array{date: string, count: int} */
    private function sentOn(Event $event): ?array
    {
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT MIN(s.due_at) AS went, COUNT(DISTINCT d.recipient_id) FILTER (WHERE d.status = :sent) AS reached
                FROM scheduled_notifications s
                LEFT JOIN notification_deliveries d ON d.type = s.type AND d.event_id = s.event_id
                WHERE s.type = :type AND s.event_id = :event AND s.cancellation_key = :key AND s.status <> :cancelled AND s.status <> :pending
                SQL,
            [
                'type' => BeforeYouCome::NAME,
                'event' => $event->getId()->toRfc4122(),
                'key' => BeforeYouCome::key($event, BeforeYouCome::DAY),
                'sent' => NotificationDeliveryStatus::Sent->value,
                'cancelled' => ScheduledNotificationStatus::Cancelled->value,
                'pending' => ScheduledNotificationStatus::Pending->value,
            ],
        );

        if (false === $row || null === $row['went']) {
            return null;
        }

        return [
            'date' => new DateTimeImmutable(Type\string()->coerce($row['went']), new DateTimeZone('UTC'))->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d'),
            'count' => Type\int()->coerce($row['reached']),
        ];
    }

    /** Whether the day's send has gone, or is going. */
    public function dayWent(Event $event): bool
    {
        return false !== $this->connection->fetchOne(
            'SELECT 1 FROM scheduled_notifications WHERE cancellation_key = :key AND status IN (:went) LIMIT 1',
            [
                'key' => BeforeYouCome::key($event, BeforeYouCome::DAY),
                'went' => Vec\map(
                    Vec\filter(ScheduledNotificationStatus::cases(), static fn (ScheduledNotificationStatus $status): bool => !Iter\contains([ScheduledNotificationStatus::Pending, ScheduledNotificationStatus::Cancelled], $status)),
                    static fn (ScheduledNotificationStatus $status): string => $status->value,
                ),
            ],
            ['went' => ArrayParameterType::STRING],
        );
    }

    private function cancelWaiting(Event $event): void
    {
        foreach ([BeforeYouCome::DAY, BeforeYouCome::TEXTS, BeforeYouCome::RECOVERY] as $kind) {
            $this->notificationScheduler->cancel(BeforeYouCome::key($event, $kind));
        }

        $late = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT cancellation_key FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = :pending',
            ['type' => BeforeYouCome::NAME, 'event' => $event->getId()->toRfc4122(), 'pending' => ScheduledNotificationStatus::Pending->value],
        ));

        foreach ($late as $key) {
            $this->notificationScheduler->cancel($key);
        }
    }

    private function waitingAfterSend(Event $event): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(DISTINCT recipient_id) FROM notification_deliveries
                WHERE type = :type AND event_id = :event AND status = :pending
                SQL,
            ['type' => BeforeYouCome::NAME, 'event' => $event->getId()->toRfc4122(), 'pending' => NotificationDeliveryStatus::Pending->value],
        ));
    }

    /** A text already fanned out and still waiting, for credits or for the morning, never goes once the switch is off. */
    private function cancelPendingTexts(Event $event): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET status = :cancelled, finished_at = :now
                WHERE type = :type AND event_id = :event AND channel IN (:texts) AND status = :pending
                  AND (claimed_until IS NULL OR claimed_until < :now)
                SQL,
            [
                'cancelled' => NotificationDeliveryStatus::Cancelled->value,
                'now' => $this->clock->now()->format('Y-m-d H:i:s'),
                'type' => BeforeYouCome::NAME,
                'event' => $event->getId()->toRfc4122(),
                'texts' => [NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
                'pending' => NotificationDeliveryStatus::Pending->value,
            ],
            ['texts' => ArrayParameterType::STRING],
        );
    }

    private function refuseDraft(Event $event): void
    {
        if (EventStatus::Draft === $event->getStatus()) {
            throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans('automatic_messages.draft'));
        }
    }

    /** Published and not started or over: a paused event's send waits (epic 36, §9). */
    private function live(Event $event): bool
    {
        $now = $this->clock->now();

        return !Iter\contains([EventPhase::Draft, EventPhase::Finished], EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now))
            && $now < $event->getStartsAt();
    }
}
