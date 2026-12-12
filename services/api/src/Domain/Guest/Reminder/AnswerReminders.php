<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Audit\Auditor;
use App\Domain\Event\Interfaces\EventDatesMovedInterface;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AnswerDue;
use App\Enum\AskAgain;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\EventStatus;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Reminders to answer (sc-3974): one send a day for each day the event's dates plan, written again whenever those dates, the menu's closes, the event's state or the switch change, and the Messages page's Automatic messages card. */
final readonly class AnswerReminders implements EventDatesMovedInterface
{
    public const string SWITCHED = 'guests.answer_reminders_switched';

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
                    $planned[] = ['day' => $day, 'dues' => [AnswerDue::AskAgain]];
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

    /**
     * The card's one row for this story: `next` the first day still ahead with how many it would go to as things stand, `waiting` every send it holds after one a day and four an event, which the off confirm counts.
     *
     * @return array<string, mixed>
     */
    public function card(Event $event): array
    {
        $now = $this->clock->now();
        $picksClose = $this->answersOwed->picksClose($event);
        $unavailable = AnswerReminderDates::unavailable($event, $picksClose, $now);
        $published = EventStatus::Draft !== $event->getStatus();
        $on = $published && !$unavailable && $event->remindsGuestsToAnswer();
        $days = AnswerReminderDates::ahead($event, $picksClose, $now);
        $owed = $this->answersOwed->owed($event, $now);
        $sent = $this->sent($event);
        $counts = [];

        foreach ($days as $planned) {
            $count = 0;

            foreach ($owed as $guest => $dues) {
                if (($sent[$guest] ?? 0) >= AnswerReminder::AT_MOST_PER_EVENT || !Iter\any($dues, static fn (AnswerDue $due): bool => Iter\contains($planned['dues'], $due))) {
                    continue;
                }

                $sent[$guest] = ($sent[$guest] ?? 0) + 1;
                ++$count;
            }

            $counts[] = $count;
        }

        $first = $days[0] ?? null;

        return [
            'published' => $published,
            'rows' => [[
                'key' => self::REMINDERS,
                'on' => $on,
                'available' => $published && !$unavailable,
                'unavailable' => $unavailable,
                'noReplyBy' => null === $event->getReplyBy(),
                'time' => AnswerReminderDates::AT,
                'next' => $on && null !== $first ? ['date' => $first['day'], 'count' => $counts[0] ?? 0] : null,
                'waiting' => $on ? Iter\reduce($counts, static fn (int $sum, int $one): int => $sum + $one, 0) : 0,
            ]],
        ];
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
