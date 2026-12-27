<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Audit\Auditor;
use App\Domain\Event\Interfaces\EventDatesMovedInterface;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Interfaces\ReminderTextsInterface;
use App\Domain\Messaging\Interfaces\ReminderWhatsAppInterface;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AnswerDue;
use App\Enum\AskAgain;
use App\Enum\DeliveryNotSentReason;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\EventStatus;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Reminders to answer (sc-3974): one send a day for each day the event's dates plan, written again whenever those dates, the menu's closes, the event's state or the switch change, and the Messages page's Automatic messages card. */
final readonly class AnswerReminders implements EventDatesMovedInterface, ReminderTextsInterface, ReminderWhatsAppInterface
{
    public const string SWITCHED = 'guests.answer_reminders_switched';

    public const string TEXTS_SWITCHED = 'guests.answer_reminder_texts_switched';

    public const string WHATSAPP_SWITCHED = 'guests.answer_reminder_whatsapp_switched';

    public const string REMINDERS = 'reminders';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private AnswersOwed $answersOwed,
        private GuestRepository $guestRepository,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** A saved ask the new start or Reply by rules out is Not sent: too late, and moving the date back never restores it (sc-1363). */
    public function datesMoved(Event $event): void
    {
        foreach ($this->guestRepository->findOnList($event) as $guest) {
            $on = $guest->getAskAgainOn();

            if (AskAgain::On === $guest->getAskAgain() && null !== $on && !AskAgainDates::asked($guest, $this->clock->now()) && !AskAgainDates::stillFits($guest, $on->format('Y-m-d'))) {
                $guest->askAgainTooLate();
            }
        }

        $this->entityManager->flush();
        $this->plan($event);
    }

    /** In the caller's transaction, after it changed what the days come from. A day whose send is already due is left to the worker. */
    public function plan(Event $event): void
    {
        $now = $this->clock->now();
        $wanted = [];

        if (self::live($event, $now)) {
            $planned = $event->remindsGuestsToAnswer() ? AnswerReminderDates::ahead($event, $this->answersOwed->picksClose($event), $now) : [];

            foreach ($this->askDays($event) as $day) {
                if (AnswerReminderDates::isAhead($event, $day, $now)) {
                    $planned[] = ['day' => $day, 'dues' => [AnswerDue::AskAgain], 'rules' => ['ask-again']];
                }
            }

            foreach (Dict\group_by($planned, static fn (array $one): string => $one['day']) as $day => $ones) {
                $wanted[AnswerReminder::key($event, $day)] = ['day' => $day, 'dues' => AnswerDue::ordered(Vec\flat_map($ones, static fn (array $one): array => $one['dues']))];
            }
        }

        foreach ($this->waiting($event) as $key) {
            if (!isset($wanted[$key])) {
                $this->notificationScheduler->cancel($key);
            }
        }

        foreach ($wanted as $key => $planned) {
            $this->notificationScheduler->schedule(
                AnswerReminder::NAME,
                $key,
                $event->getId()->toRfc4122() . ':' . $planned['day'],
                AnswerReminderDates::trigger($planned['day']),
                GuestAudienceResolver::owing($event->getId(), $planned['dues']),
                ['eventId' => $event->getId()->toRfc4122(), 'day' => $planned['day'], 'dues' => Vec\map($planned['dues'], static fn (AnswerDue $due): string => $due->value)],
                $event,
            );
        }
    }

    /** Refused while the event is a draft, when the switch cannot be pressed, and while Reminders to answer is unavailable. Turning it off cancels every send waiting. */
    public function switch(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            $now = $this->clock->now();

            if (EventStatus::Draft === $event->getStatus()) {
                throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans('automatic_messages.draft'));
            }

            if (AnswerReminderDates::unavailable($event, $this->answersOwed->picksClose($event), $now)) {
                throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans('automatic_messages.unavailable'));
            }

            if ($event->remindsGuestsToAnswer() === $on) {
                return;
            }

            $event->setAnswerReminders($on);
            $this->auditor->record(self::SWITCHED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['answerReminders' => [!$on, $on]]);
            $this->entityManager->flush();
            $this->plan($event);
        });
    }

    /** Its SMS as well (sc-163997), from the row's second switch: refused while the event is a draft. Off, a text already fanned out and waiting for the morning never goes; on, the next send texts, and a day already sent sends nothing late. */
    public function switchTexts(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            if (EventStatus::Draft === $event->getStatus()) {
                throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans('automatic_messages.draft'));
            }

            $this->setTexts($event, $on, $by->getId(), $by->getName());
        });
    }

    /** Ticked in an invitation's check: on once the invitation goes, in the caller's transaction (sc-163997). */
    public function textsTickedBy(Event $event, Uuid $by, string $name): void
    {
        if (EventStatus::Draft !== $event->getStatus()) {
            $this->setTexts($event, true, $by, $name);
        }
    }

    public function texts(Event $event): bool
    {
        return $event->textsAnswerReminders();
    }

    /** By WhatsApp as well (sc-181859), from its own switch: refused while the event is a draft. Off, a WhatsApp message still waiting never goes and is emailed instead, unless that day's email already went. */
    public function switchWhatsApp(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            if (EventStatus::Draft === $event->getStatus()) {
                throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans('automatic_messages.draft'));
            }

            $this->setWhatsApp($event, $on, $by->getId(), $by->getName());
        });
    }

    /** Ticked in an invitation's check: on once the invitation goes, in the caller's transaction (sc-181859). */
    public function whatsAppTickedBy(Event $event, Uuid $by, string $name): void
    {
        if (EventStatus::Draft !== $event->getStatus()) {
            $this->setWhatsApp($event, true, $by, $name);
        }
    }

    /**
     * The card's one row for this story: `next` the first day still ahead with how many it would go to as things stand, `waiting` every send it holds after one a day and four an event, which the off confirm counts.
     *
     * @return array<string, mixed>
     */
    public function card(Event $event): array
    {
        $on = $this->isOn($event);
        $sends = $this->ahead($event);
        $counts = Vec\map($sends, static fn (array $send): int => Iter\count($send['owed']));
        $first = $sends[0] ?? null;
        $published = EventStatus::Draft !== $event->getStatus();
        $unavailable = AnswerReminderDates::unavailable($event, $this->answersOwed->picksClose($event), $this->clock->now());

        return [
            'published' => $published,
            'rows' => [[
                'key' => self::REMINDERS,
                'on' => $on,
                'texts' => $event->textsAnswerReminders(),
                'whatsApp' => $event->whatsAppsAnswerReminders(),
                'savedAsks' => $published ? $this->savedAsks($event) : [],
                'available' => $published && !$unavailable,
                'unavailable' => $unavailable,
                'noReplyBy' => null === $event->getReplyBy(),
                'time' => AnswerReminderDates::AT,
                'next' => null !== $first ? ['date' => $first['day'], 'count' => $counts[0] ?? 0] : null,
                'waiting' => Iter\reduce($counts, static fn (int $sum, int $one): int => $sum + $one, 0),
            ]],
        ];
    }

    /** Published, not unavailable, and switched on. */
    public function isOn(Event $event): bool
    {
        return EventStatus::Draft !== $event->getStatus()
            && !AnswerReminderDates::unavailable($event, $this->answersOwed->picksClose($event), $this->clock->now())
            && $event->remindsGuestsToAnswer();
    }

    /**
     * Each send still to go while the switch is on, and what it would ask each guest as things stand, after one a day and four an event.
     *
     * @return list<array{day: string, rules: list<string>, owed: array<string, list<AnswerDue>>}>
     */
    public function ahead(Event $event): array
    {
        if (!$this->isOn($event)) {
            return [];
        }

        $now = $this->clock->now();
        $owed = $this->answersOwed->owed($event, $now);
        $sent = $this->sent($event);
        $sends = [];

        foreach (AnswerReminderDates::ahead($event, $this->answersOwed->picksClose($event), $now) as $planned) {
            $asked = [];

            foreach ($owed as $guest => $dues) {
                $today = Vec\filter($dues, static fn (AnswerDue $due): bool => Iter\contains($planned['dues'], $due));

                if (($sent[$guest] ?? 0) >= AnswerReminder::AT_MOST_PER_EVENT || [] === $today) {
                    continue;
                }

                $sent[$guest] = ($sent[$guest] ?? 0) + 1;
                $asked[$guest] = $today;
            }

            $sends[] = ['day' => $planned['day'], 'rules' => $planned['rules'], 'owed' => $asked];
        }

        return $sends;
    }

    /** @return list<array{day: string, guests: list<string>}> the saved asks still to go (sc-1363), which go whatever the main switch says */
    public function savedAsksAhead(Event $event): array
    {
        $now = $this->clock->now();

        if (!self::live($event, $now)) {
            return [];
        }

        $byDay = [];

        foreach ($this->guestRepository->findOnList($event) as $guest) {
            $on = $guest->getAskAgainOn();

            if (AskAgain::On !== $guest->getAskAgain() || GuestReply::Maybe !== $guest->getReply() || null === $on || AskAgainDates::asked($guest, $now)) {
                continue;
            }

            $byDay[$on->format('Y-m-d')][] = $guest->getId()->toRfc4122();
        }

        $days = Vec\sort(Vec\keys($byDay));

        return Vec\map($days, static fn (string $day): array => ['day' => $day, 'guests' => $byDay[$day]]);
    }

    /** @return int how many days' reminders a guest the event has never reminded can still be sent asking for their reply */
    public function replyDaysAhead(Event $event): int
    {
        if (!$this->isOn($event)) {
            return 0;
        }

        $days = Vec\filter(
            AnswerReminderDates::ahead($event, $this->answersOwed->picksClose($event), $this->clock->now()),
            static fn (array $planned): bool => Iter\contains($planned['dues'], AnswerDue::Reply),
        );

        return Math\minva(Iter\count($days), AnswerReminder::AT_MOST_PER_EVENT);
    }

    private function setTexts(Event $event, bool $on, Uuid $by, string $name): void
    {
        if ($event->textsAnswerReminders() === $on) {
            return;
        }

        $event->setAnswerReminderTexts($on);
        $this->auditor->record(self::TEXTS_SWITCHED, 'Event', $event->getId(), Actor::User, $by, $name, ['answerReminderTexts' => [!$on, $on]]);
        $this->entityManager->flush();

        if (!$on) {
            $this->cancelPendingTexts($event);
        }
    }

    private function setWhatsApp(Event $event, bool $on, Uuid $by, string $name): void
    {
        if ($event->whatsAppsAnswerReminders() === $on) {
            return;
        }

        $event->setAnswerReminderWhatsApp($on);
        $this->auditor->record(self::WHATSAPP_SWITCHED, 'Event', $event->getId(), Actor::User, $by, $name, ['answerReminderWhatsApp' => [!$on, $on]]);
        $this->entityManager->flush();

        if (!$on) {
            $this->emailPendingWhatsApp($event);
        }
    }

    /** A WhatsApp message already fanned out and still waiting, for credits or for 09:00, never goes once WhatsApp is off: it goes by email instead to a guest with an address whose day's email has not gone, is recorded as an email with no address for a guest with none, and otherwise does not go at all. */
    private function emailPendingWhatsApp(Event $event): void
    {
        $parameters = [
            'now' => $this->clock->now()->format('Y-m-d H:i:s'),
            'type' => AnswerReminder::NAME,
            'event' => $event->getId()->toRfc4122(),
            'whatsapp' => NotificationChannel::WhatsApp->value,
            'email' => NotificationChannel::Email->value,
            'pending' => NotificationDeliveryStatus::Pending->value,
        ];

        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET channel = :email, address = g.email, held = NULL, next_attempt_at = :now, last_error = NULL
                FROM guests g
                WHERE g.id = d.recipient_id
                  AND d.type = :type AND d.event_id = :event AND d.channel = :whatsapp AND d.status = :pending
                  AND (d.claimed_until IS NULL OR d.claimed_until < :now)
                  AND g.email IS NOT NULL AND g.email <> ''
                  AND NOT EXISTS (
                      SELECT 1 FROM notification_deliveries e
                      WHERE e.type = d.type AND e.source_id = d.source_id AND e.recipient_id = d.recipient_id AND e.channel = :email
                  )
                SQL,
            $parameters,
        );
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET channel = :email, address = NULL, held = NULL, status = :failed, not_sent_reason = :noAddress, finished_at = :now, last_error = NULL
                FROM guests g
                WHERE g.id = d.recipient_id
                  AND d.type = :type AND d.event_id = :event AND d.channel = :whatsapp AND d.status = :pending
                  AND (d.claimed_until IS NULL OR d.claimed_until < :now)
                  AND (g.email IS NULL OR g.email = '')
                  AND NOT EXISTS (
                      SELECT 1 FROM notification_deliveries e
                      WHERE e.type = d.type AND e.source_id = d.source_id AND e.recipient_id = d.recipient_id AND e.channel = :email
                  )
                SQL,
            [...$parameters, 'failed' => NotificationDeliveryStatus::Failed->value, 'noAddress' => DeliveryNotSentReason::NoAddress->value],
        );
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET status = :cancelled, finished_at = :now
                WHERE type = :type AND event_id = :event AND channel = :whatsapp AND status = :pending
                  AND (claimed_until IS NULL OR claimed_until < :now)
                SQL,
            [...Dict\filter_keys($parameters, static fn (string $key): bool => 'email' !== $key), 'cancelled' => NotificationDeliveryStatus::Cancelled->value],
        );
    }

    /** @return list<array{date: string, count: int}> */
    private function savedAsks(Event $event): array
    {
        if ($event->remindsGuestsToAnswer()) {
            return [];
        }

        return Vec\map($this->savedAsksAhead($event), static fn (array $ask): array => ['date' => $ask['day'], 'count' => Iter\count($ask['guests'])]);
    }

    /** A text already fanned out and still waiting, for credits or for 09:00 (sc-112821), never goes once its SMS is off; its email still does. */
    private function cancelPendingTexts(Event $event): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET status = :cancelled, finished_at = :now
                WHERE type = :type AND event_id = :event AND channel = :sms AND status = :pending
                  AND (claimed_until IS NULL OR claimed_until < :now)
                SQL,
            [
                'cancelled' => NotificationDeliveryStatus::Cancelled->value,
                'now' => $this->clock->now()->format('Y-m-d H:i:s'),
                'type' => AnswerReminder::NAME,
                'event' => $event->getId()->toRfc4122(),
                'sms' => NotificationChannel::Sms->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
            ],
        );
    }

    /** Published and not over: a paused event's sends wait (epic 36, §9). */
    private static function live(Event $event, DateTimeImmutable $now): bool
    {
        return !Iter\contains([EventPhase::Draft, EventPhase::Finished], EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now));
    }

    /** @return array<string, int> by guest, how many days' have gone to them for this event, by any channel */
    private function sent(Event $event): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT recipient_id, COUNT(DISTINCT source_id) AS sent
                FROM notification_deliveries
                WHERE type = :type AND event_id = :event AND recipient_kind = :kind AND status = :sent AND collapsed_into IS NULL
                GROUP BY recipient_id
                SQL,
            ['type' => AnswerReminder::NAME, 'event' => $event->getId()->toRfc4122(), 'kind' => NotificationAudienceKind::Guest->value, 'sent' => NotificationDeliveryStatus::Sent->value],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [Type\string()->coerce($row['recipient_id']), Type\int()->coerce($row['sent'])]));
    }

    /** @return list<string> each day a Not sure yet guest chose to be asked again (sc-1363), which goes with the switch on or off */
    private function askDays(Event $event): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT DISTINCT ask_again_on FROM guests WHERE event_id = :event AND host_id IS NULL AND reply = :maybe AND ask_again = :on AND ask_again_on IS NOT NULL',
            ['event' => $event->getId()->toRfc4122(), 'maybe' => GuestReply::Maybe->value, 'on' => AskAgain::On->value],
        ));
    }

    /** @return list<string> the cancellation keys of the event's sends still to go */
    private function waiting(Event $event): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT cancellation_key FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = :pending',
            ['type' => AnswerReminder::NAME, 'event' => $event->getId()->toRfc4122(), 'pending' => ScheduledNotificationStatus::Pending->value],
        ));
    }
}
