<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Event\Interfaces\EventEndedInterface;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Staff\Link\Text\StaffTextStops;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\ShiftNotice\Model\ShiftTold;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Enum\EventPhase;
use App\Repository\StaffMemberRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Called after the change is flushed, inside its transaction, so the notice and the change commit together (sc-4333). */
final readonly class ShiftNotices implements EventEndedInterface
{
    public const string WAIT = 'PT15M';

    /** Legal #207443 sets 48 hours as the hard limit on keeping a removed worker's number for the text that tells them, and the sweep runs every five minutes: a quarter of an hour short of it, so a missed run still leaves one in time. */
    public const string REMOVAL_KEPT_FOR = 'PT47H45M';

    public function __construct(
        private ToldShifts $toldShifts,
        private NotificationScheduler $notificationScheduler,
        private ClockInterface $clock,
        private ShiftUrgency $shiftUrgency,
        private ShiftSnapshots $shiftSnapshots,
        private StaffMemberRepository $staffMemberRepository,
        private ShiftReminders $shiftReminders,
        private StaffTextStops $staffTextStops,
    ) {
    }

    /** Before their briefing went, or once the event is Finished, nothing; with nothing differing, one waiting is taken back. Their reminders are planned again either way. */
    public function changed(StaffMember ...$entries): void
    {
        $now = $this->clock->now();
        $this->shiftReminders->plan(...$entries);

        foreach ($entries as $entry) {
            $event = $entry->getEvent();

            if (null === $entry->getTold() || EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
                continue;
            }

            if ([] === $this->toldShifts->changesOf($entry)) {
                $this->toldShifts->sameHoursNow($entry);
                $this->notificationScheduler->cancel(ShiftChangeNotice::key($entry));

                continue;
            }

            $this->notificationScheduler->schedule(
                ShiftChangeNotice::NAME,
                ShiftChangeNotice::key($entry),
                ShiftChangeNotice::source($entry),
                Trigger::at($now->add(new DateInterval(self::WAIT))),
                Audience::staffMember($event->getId(), $entry->getId()),
                ['staffMemberId' => $entry->getId()->toRfc4122()],
                $event,
            );
        }
    }

    /** The briefing tells them everything as it stands, so a change waiting to go has nothing left to say. The caller flushes. */
    public function briefed(StaffMember $entry): void
    {
        $this->toldShifts->toldNow($entry);
        $this->notificationScheduler->cancel(ShiftChangeNotice::key($entry));
        $this->shiftReminders->plan($entry);
    }

    /** Taken off the roster after their briefing went: one last message, by push or text as the audience finds them, and nothing after it. Called before the entry is removed. */
    public function removed(StaffMember $entry): void
    {
        if (null === $entry->getTold()) {
            return;
        }

        $event = $entry->getEvent();
        $now = $this->clock->now();
        $mobile = null === $entry->getContactsErasedAt() ? $entry->getMobile() : null;
        $textable = null !== $mobile && !$this->staffTextStops->stoppedNumber($event, $mobile);
        $this->notificationScheduler->schedule(
            StaffRemovedNotice::NAME,
            StaffRemovedNotice::NAME . ':' . $entry->getId()->toRfc4122(),
            $entry->getId()->toRfc4122(),
            Trigger::at($now->add(new DateInterval(self::WAIT))),
            Audience::removedStaffMember($event->getId(), $entry->getAccount()?->getId(), $entry->getId(), $textable ? $mobile : null),
            ['eventId' => $event->getId()->toRfc4122(), 'startsAt' => Vec\map($this->shiftUrgency->startsOf($entry), static fn (DateTimeImmutable $start): string => $start->format(\DATE_ATOM))],
            $event,
            $now->add(new DateInterval(self::REMOVAL_KEPT_FOR)),
        );
    }

    /** Every notice still waiting for them. */
    public function withdraw(StaffMember $entry): void
    {
        $this->notificationScheduler->cancel(ShiftChangeNotice::key($entry));
        $this->shiftReminders->forget($entry);
    }

    /** After End now, only to those with a shift still to start, dated the soonest of them. */
    public function ended(Event $event): void
    {
        $now = $this->clock->now();
        $calledOff = EventPhase::calledOff($event->getEndedAt(), $event->getStartsAt());
        $zone = new DateTimeZone($event->getTimeZone());

        foreach ($this->staffMemberRepository->findOnEvent($event) as $entry) {
            $this->notificationScheduler->cancel(ShiftChangeNotice::key($entry));

            if (null === $entry->getTold()) {
                continue;
            }

            $ahead = Vec\sort(Vec\filter(
                Vec\map($this->shiftSnapshots->of($entry)->shifts, static fn (array $times): DateTimeImmutable => ShiftClock::instant(ShiftTold::wall($times[0]), $event)),
                static fn (DateTimeImmutable $start): bool => $start > $now,
            ));

            if (!$calledOff && [] === $ahead) {
                continue;
            }

            $day = $calledOff ? $event->getStartsAt() : $ahead[0];
            $this->notificationScheduler->schedule(
                ShiftConcludedNotice::NAME,
                ShiftConcludedNotice::key($entry),
                $entry->getId()->toRfc4122(),
                Trigger::at($now),
                Audience::staffMember($event->getId(), $entry->getId()),
                [
                    'staffMemberId' => $entry->getId()->toRfc4122(),
                    'kind' => $calledOff ? ShiftConcludedNotice::CALLED_OFF : ShiftConcludedNotice::ENDED,
                    'day' => $day->setTimezone($zone)->format('Y-m-d'),
                    'startsAt' => Vec\map($this->shiftUrgency->startsOf($entry), static fn (DateTimeImmutable $start): string => $start->format(\DATE_ATOM)),
                ],
                $event,
            );
        }
    }
}
