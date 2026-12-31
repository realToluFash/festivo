<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Audit\Auditor;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\ShiftAbsence;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\ShiftNoticeRoute;
use App\Enum\StaffBriefStatus;
use App\Http\Exception\ApiException;
use App\Repository\ShiftAbsenceRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** S3, the reminder the day before (sc-4333), and with it the end-of-shift reminder that shares its switch (sc-12923): planned for each person whenever their shifts, their briefing or the switch change, and the staffing page's card. */
final readonly class ShiftReminders
{
    public const string SWITCHED = 'staff.reminder_switched';

    private const string AT = '10:00';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private StaffShiftRepository $staffShiftRepository,
        private ShiftAbsenceRepository $shiftAbsenceRepository,
        private StaffMemberRepository $staffMemberRepository,
        private ShiftNoticeReach $shiftNoticeReach,
        private ShiftReminderNotice $shiftReminderNotice,
        private ClockOutReminders $clockOutReminders,
        private UsageMeter $usageMeter,
        private UnitPricer $unitPricer,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** One already due is left for the worker, which reads it again. One held, through a pause say, lapses at the day's first start rather than going after it. */
    public function plan(StaffMember ...$entries): void
    {
        $now = $this->clock->now();

        foreach ($entries as $entry) {
            $this->clockOutReminders->plan($entry);
            $event = $entry->getEvent();
            $wanted = [];
            $firstStart = [];

            if ($event->remindsStaff() && StaffBriefStatus::None !== $entry->getBriefStatus() && EventPhase::Finished !== self::phase($event, $now)) {
                $absent = self::marked($this->shiftAbsenceRepository->findOfPerson($entry));

                foreach (Vec\filter($this->staffShiftRepository->findOfPerson($entry), static fn (StaffShift $shift): bool => !isset($absent[self::place($shift, $entry)])) as $shift) {
                    $day = $shift->getStartsAt()->format('Y-m-d');
                    $key = ShiftReminderNotice::key($entry, $day);
                    $wanted[$key] = $day;
                    $firstStart[$key] = isset($firstStart[$key]) && $firstStart[$key] < $shift->getStartsAt() ? $firstStart[$key] : $shift->getStartsAt();
                }
            }

            foreach ($this->waiting($entry) as $key) {
                if (!isset($wanted[$key])) {
                    $this->notificationScheduler->cancel($key);
                }
            }

            foreach ($wanted as $key => $day) {
                if (self::trigger($day)->dueAt(EventTimes::of($event)) <= $now) {
                    continue;
                }

                $this->notificationScheduler->schedule(
                    ShiftReminderNotice::NAME,
                    $key,
                    $entry->getId()->toRfc4122() . ':' . $day,
                    self::trigger($day),
                    Audience::staffMember($event->getId(), $entry->getId()),
                    ['staffMemberId' => $entry->getId()->toRfc4122(), 'day' => $day],
                    $event,
                    ShiftClock::instant($firstStart[$key], $event),
                );
            }
        }
    }

    public function forget(StaffMember $entry): void
    {
        $this->clockOutReminders->forget($entry);

        foreach ($this->waiting($entry) as $key) {
            $this->notificationScheduler->cancel($key);
        }
    }

    /** Refused 409 `event_concluded` once the event is Finished, when the card has no switch. */
    public function switch(Event $event, bool $on, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $on, $by): void {
            if (EventPhase::Finished === self::phase($event, $this->clock->now())) {
                throw new ApiException(ErrorCode::EventConcluded, $this->translator->trans('staff.reminder_concluded'));
            }

            if ($event->remindsStaff() === $on) {
                return;
            }

            $event->setStaffReminder($on);
            $this->auditor->record(self::SWITCHED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['staffReminder' => [!$on, $on]]);
            $this->entityManager->flush();
            $this->plan(...$this->staffMemberRepository->findOnEvent($event));
        });

        $this->staffRosterPublisher->publish($event);
    }

    /** @return array<string, mixed> `next` and `sent` dated the day the reminder goes, `sent` the last that went to anyone; `texts` the next one's going by text, priced, until one has gone (sc-96965); `clockOutTexts` the end-of-shift reminders still to come by text (sc-12923) */
    public function card(Event $event): array
    {
        $now = $this->clock->now();
        $phase = self::phase($event, $now);
        $times = EventTimes::of($event);
        $shifts = Vec\filter($this->staffShiftRepository->findOnEvent($event), static fn (StaffShift $shift): bool => [] !== $shift->getPeople());
        $days = Vec\sort(Vec\unique(Vec\map($shifts, static fn (StaffShift $shift): string => $shift->getStartsAt()->format('Y-m-d'))));
        $sent = null;

        foreach (Vec\reverse($days) as $day) {
            if (self::trigger($day)->dueAt($times) > $now) {
                continue;
            }

            $count = $this->sentOn($event, $day);

            if ($count > 0) {
                $sent = ['date' => self::dayBefore($day), 'count' => $count];

                break;
            }
        }

        $routes = $this->shiftNoticeReach->routes($event, self::people(...$shifts));
        $ahead = self::people(...Vec\filter($shifts, static fn (StaffShift $shift): bool => ShiftClock::instant($shift->getStartsAt(), $event) > $now));
        $unpriced = $this->unpriced(Vec\values(Vec\filter($ahead, static fn (StaffMember $one): bool => ShiftNoticeRoute::Text === ($routes[$one->getId()->toRfc4122()] ?? null))));
        $reaches = static fn (StaffMember $one): bool => ($routes[$one->getId()->toRfc4122()] ?? ShiftNoticeRoute::None)->reaches() && !isset($unpriced[$one->getId()->toRfc4122()]);
        $absent = self::marked($this->shiftAbsenceRepository->findOnEvent($event));
        $next = null;
        $texts = null;

        foreach ($days as $day) {
            if (self::trigger($day)->dueAt($times) <= $now) {
                continue;
            }

            $onDay = Vec\filter($shifts, static fn (StaffShift $shift): bool => $shift->getStartsAt()->format('Y-m-d') === $day);
            $reminded = Vec\filter(
                self::people(...$onDay),
                static fn (StaffMember $one): bool => StaffBriefStatus::None !== $one->getBriefStatus()
                    && $reaches($one)
                    && Iter\any($onDay, static fn (StaffShift $shift): bool => Iter\contains($shift->getPeople(), $one) && !isset($absent[self::place($shift, $one)])),
            );

            if ([] !== $reminded) {
                $next = ['date' => self::dayBefore($day), 'count' => Iter\count($reminded)];
                $texts = $this->texts($event, Vec\filter($reminded, static fn (StaffMember $one): bool => ShiftNoticeRoute::Text === $routes[$one->getId()->toRfc4122()]), $day);

                break;
            }
        }

        $briefed = Vec\filter($ahead, static fn (StaffMember $one): bool => StaffBriefStatus::None !== $one->getBriefStatus());

        return [
            'on' => $event->remindsStaff(),
            'time' => self::AT,
            'next' => $next,
            'notBriefed' => Iter\count($ahead) - Iter\count($briefed),
            'unreachable' => Iter\count(Vec\filter($briefed, static fn (StaffMember $one): bool => !$reaches($one))),
            'texts' => null === $sent ? $texts : null,
            'sent' => $sent,
            'clockOutTexts' => $this->clockOutTexts($event, $shifts, $routes, $now),
            'concluded' => match (true) {
                EventPhase::Finished !== $phase => null,
                EventPhase::calledOff($event->getEndedAt(), $event->getStartsAt()) => ShiftConcludedNotice::CALLED_OFF,
                default => ShiftConcludedNotice::ENDED,
            },
        ];
    }

    /**
     * The next reminder's texts as sc-3931's preview prices them now: each paid only while the credits cover its whole cost, and those they do not cover counted apart. Push is never counted, and texts have nothing included (sc-3931, Decided, 31 Oct).
     *
     * @param list<StaffMember> $byText
     *
     * @return ?array{count: int, credits: int, short: int}
     */
    private function texts(Event $event, array $byText, string $day): ?array
    {
        if ([] === $byText) {
            return null;
        }

        $uses = Vec\filter_nulls(Vec\map($byText, fn (StaffMember $one): ?MeteredUse => $this->shiftReminderNotice->textUse($one, $day)));
        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), $uses);

        return [
            'count' => Iter\count($byText),
            'credits' => $forecast->credits,
            'short' => $forecast->short(),
        ];
    }

    /**
     * One for each person on each shift whose reminder is still to come and would go by text as things stand, briefed or not (Decided, 1 Nov): a number with no price can't be reached.
     *
     * @param list<StaffShift>                $shifts
     * @param array<string, ShiftNoticeRoute> $routes
     */
    private function clockOutTexts(Event $event, array $shifts, array $routes, DateTimeImmutable $now): int
    {
        if (!$event->remindsStaff()) {
            return 0;
        }

        $byText = Vec\filter(
            Vec\flat_map(Vec\filter($shifts, static fn (StaffShift $shift): bool => ClockOutReminders::dueAt($shift) > $now), static fn (StaffShift $shift): array => $shift->getPeople()),
            static fn (StaffMember $one): bool => ShiftNoticeRoute::Text === ($routes[$one->getId()->toRfc4122()] ?? null),
        );
        $unpriced = $this->unpriced(Vec\values(Dict\unique_by($byText, static fn (StaffMember $one): string => $one->getId()->toRfc4122())));

        return Iter\count(Vec\filter($byText, static fn (StaffMember $one): bool => !isset($unpriced[$one->getId()->toRfc4122()])));
    }

    /**
     * @param list<StaffMember> $byText
     *
     * @return array<string, true> those no text can be sent to for want of a price, by id: the card counts them among the people who can't be reached (sc-148721)
     */
    private function unpriced(array $byText): array
    {
        $priced = Vec\values(Vec\filter($byText, static fn (StaffMember $one): bool => null !== SmsMeteredUse::of($one->getMobile(), 1)));
        $gaps = $this->unitPricer->gaps(...Vec\filter_nulls(Vec\map($priced, static fn (StaffMember $one): ?MeteredUse => SmsMeteredUse::of($one->getMobile(), 1))));

        return Dict\from_entries(Vec\map(Vec\keys($gaps), static fn (int $place): array => [$priced[$place]->getId()->toRfc4122(), true]));
    }

    private function sentOn(Event $event, string $day): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(DISTINCT d.recipient_id)
                FROM notification_deliveries d
                JOIN scheduled_notifications n ON n.id = d.scheduled_notification_id
                WHERE n.type = :type AND n.event_id = :event AND d.status = :sent AND n.payload->>'day' = :day
                SQL,
            ['type' => ShiftReminderNotice::NAME, 'event' => $event->getId()->toRfc4122(), 'sent' => NotificationDeliveryStatus::Sent->value, 'day' => $day],
        ));
    }

    /** @return list<string> the cancellation keys of the person's reminders still to go */
    private function waiting(StaffMember $entry): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            "SELECT cancellation_key FROM scheduled_notifications WHERE type = :type AND split_part(source_id, ':', 1) = :person AND status = :pending",
            ['type' => ShiftReminderNotice::NAME, 'person' => $entry->getId()->toRfc4122(), 'pending' => ScheduledNotificationStatus::Pending->value],
        ));
    }

    /**
     * @param list<ShiftAbsence> $marks
     *
     * @return array<string, true> the places marked Can't make it (sc-112434): a day whose shifts are all marked is skipped
     */
    private static function marked(array $marks): array
    {
        $absent = [];

        foreach ($marks as $mark) {
            $absent[self::place($mark->getShift(), $mark->getStaffMember())] = true;
        }

        return $absent;
    }

    private static function place(StaffShift $shift, StaffMember $person): string
    {
        return $shift->getId()->toRfc4122() . ':' . $person->getId()->toRfc4122();
    }

    /** @return list<StaffMember> each once */
    private static function people(StaffShift ...$shifts): array
    {
        return Vec\values(Dict\unique_by(Vec\flat_map($shifts, static fn (StaffShift $shift): array => $shift->getPeople()), static fn (StaffMember $one): string => $one->getId()->toRfc4122()));
    }

    private static function trigger(string $day): Trigger
    {
        return Trigger::relativeTo($day, '-P1D', self::AT);
    }

    private static function dayBefore(string $day): string
    {
        return new DateTimeImmutable($day)->modify('-1 day')->format('Y-m-d');
    }

    private static function phase(Event $event, DateTimeImmutable $now): EventPhase
    {
        return EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
    }
}
