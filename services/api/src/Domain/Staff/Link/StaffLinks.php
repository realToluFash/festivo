<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link;

use App\Audit\Auditor;
use App\Domain\Staff\Attendance\Clocking;
use App\Domain\Staff\Briefing\BriefingTracker;
use App\Domain\Staff\Link\Text\StaffLinkTextWithdrawal;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\ShiftNotice\ShiftNotices;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\StaffBriefStatus;
use App\Enum\StaffLinkStatus;
use App\Http\Exception\ApiException;
use App\Http\LinkTokens;
use App\Repository\StaffLinkTokenRepository;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Each person's own link (sc-3912): a token per delivery (StaffLinkIssuer); how far the link got lives on the person and only moves forward. Mark as sent and Replace link withdraw a text still waiting (sc-77904). */
final readonly class StaffLinks
{
    public const string ISSUED = 'staff.link_issued';

    public const string MARKED_SENT = 'staff.link_marked_sent';

    public const string REPLACED = 'staff.link_replaced';

    private const string OPENS_BEFORE = '-12 hours';

    private const string ENDS_AFTER = '+2 hours';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffLinkIssuer $staffLinkIssuer,
        private StaffLinkTextWithdrawal $staffLinkTextWithdrawal,
        private StaffLinkTokenRepository $staffLinkTokenRepository,
        private StaffShiftRepository $staffShiftRepository,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private Clocking $clocking,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private BriefingTracker $briefingTracker,
        private ShiftNotices $shiftNotices,
    ) {
    }

    /** The link with its plain token, returned once and never kept; recorded `as` Copied or Shared unless it already went. */
    public function deliver(StaffMember $entry, User $by, StaffLinkStatus $as = StaffLinkStatus::Copied): string
    {
        if (null === $entry->getMobile()) {
            throw new ApiException(ErrorCode::Conflict, $this->translator->trans('staff.link_needs_mobile'));
        }

        $url = $this->entityManager->wrapInTransaction(function () use ($entry, $by, $as): string {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $url = $this->staffLinkIssuer->issue($entry);

            if (!$entry->getLinkStatus()->delivered()) {
                $entry->linkMoved($as, $by, $this->clock->now());
            }

            $this->audit(self::ISSUED, $entry, $by);
            $this->entityManager->flush();

            return $url;
        });

        $this->staffRosterPublisher->publish($entry->getEvent());

        return $url;
    }

    public function markSent(StaffMember $entry, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($entry, $by): void {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->staffLinkTextWithdrawal->withdraw($entry);

            if ($entry->getLinkStatus()->handedOut()) {
                $entry->linkMoved(StaffLinkStatus::Sent, $by, $this->clock->now());
                $this->audit(self::MARKED_SENT, $entry, $by);
            }

            $this->entityManager->flush();
        });

        $this->staffRosterPublisher->publish($entry->getEvent());
    }

    public function replace(StaffMember $entry, User $by): void
    {
        $this->entityManager->wrapInTransaction(function () use ($entry, $by): void {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->staffLinkTextWithdrawal->withdraw($entry);
            $this->staffLinkTokenRepository->endAllOf($entry);
            $entry->linkAccount(null);
            $entry->linkMoved(StaffLinkStatus::None, null, null);
            $this->audit(self::REPLACED, $entry, $by);
            $this->entityManager->flush();
        });

        $this->staffRosterPublisher->publish($entry->getEvent());
    }

    public function find(#[SensitiveParameter] string $token): ?StaffMember
    {
        return $this->staffLinkTokenRepository->findOneByTokenHash(LinkTokens::hash($token))?->getStaffMember();
    }

    /** Opened in the Link column, and Read for a briefing that was handed out (sc-3917). The first open with nothing yet recorded of what they were told records the page as it stands, so a briefing read through an unmarked copy went (sc-4333); the window's end keeps a Finished event from recording. */
    public function opened(StaffMember $entry): void
    {
        if (!$this->window($entry)->open) {
            return;
        }

        if (StaffLinkStatus::Opened === $entry->getLinkStatus() && !$this->briefingTracker->anOpenMoves($entry) && !self::anOpenRecords($entry)) {
            return;
        }

        $moved = $this->entityManager->wrapInTransaction(function () use ($entry): bool {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $opened = StaffLinkStatus::Opened !== $entry->getLinkStatus();

            if ($opened) {
                $entry->linkMoved(StaffLinkStatus::Opened, null, $this->clock->now());
            }

            $read = $this->briefingTracker->opened($entry);
            $told = self::anOpenRecords($entry);

            if ($told) {
                $this->shiftNotices->briefed($entry);
            }

            $this->entityManager->flush();

            return $opened || $read || $told;
        });

        if ($moved) {
            $this->staffRosterPublisher->publish($entry->getEvent());
        }
    }

    private static function anOpenRecords(StaffMember $entry): bool
    {
        return null === $entry->getTold() && (StaffBriefStatus::None !== $entry->getBriefStatus() || null !== $entry->getBriefCopyAt());
    }

    /** From 12 hours before their first shift starts until 2 hours after their last one ends or the event's end, whichever comes first; not yet while they have no shift, and never once the event has finished; past it, the clock card alone while they are still clocked in. */
    public function window(StaffMember $entry): StaffLinkWindow
    {
        $event = $entry->getEvent();
        $now = $this->clock->now();
        $shifts = $this->staffShiftRepository->findOfPerson($entry);

        if ($this->finished($event, $now)) {
            return StaffLinkWindow::ended($this->clocking->openUntil($entry));
        }

        if ([] === $shifts) {
            return StaffLinkWindow::noShiftYet();
        }

        [$from, $until] = self::span($shifts, $event);

        return match (true) {
            $now < $from => StaffLinkWindow::notYet($from, $until),
            $now >= $until => StaffLinkWindow::ended($this->clocking->openUntil($entry)),
            default => StaffLinkWindow::open($until),
        };
    }

    /** Whether the link was open when the event finished, at its end or its early end (sc-3585), so the event's end is what closed it (27 Nov, sc-3918). */
    public function endedWithTheEvent(StaffMember $entry): bool
    {
        $event = $entry->getEvent();
        $shifts = $this->staffShiftRepository->findOfPerson($entry);

        if ([] === $shifts || !$this->finished($event, $this->clock->now())) {
            return false;
        }

        $endedAt = $event->getEndedAt();
        if (EventPhase::calledOff($endedAt, $event->getStartsAt())) {
            return false;
        }

        [$from, $until] = self::span($shifts, $event);
        $finishedAt = null !== $endedAt && $endedAt < $event->getEndsAt() ? $endedAt : $event->getEndsAt();

        return $from <= $finishedAt && $finishedAt <= $until;
    }

    /**
     * @param non-empty-list<StaffShift> $shifts
     *
     * @return array{0: DateTimeImmutable, 1: DateTimeImmutable}
     */
    private static function span(array $shifts, Event $event): array
    {
        $starts = Vec\map($shifts, static fn (StaffShift $shift): DateTimeImmutable => ShiftClock::instant($shift->getStartsAt(), $event));
        $ends = Vec\map($shifts, static fn (StaffShift $shift): DateTimeImmutable => ShiftClock::instant($shift->getEndsAt(), $event));
        $from = Iter\reduce($starts, static fn (DateTimeImmutable $one, DateTimeImmutable $other): DateTimeImmutable => $other < $one ? $other : $one, $starts[0])->modify(self::OPENS_BEFORE);
        $until = Iter\reduce($ends, static fn (DateTimeImmutable $one, DateTimeImmutable $other): DateTimeImmutable => $other > $one ? $other : $one, $ends[0])->modify(self::ENDS_AFTER);

        return [$from, $event->getEndsAt() < $until ? $event->getEndsAt() : $until];
    }

    /**
     * @param list<StaffMember> $staff
     *
     * @return list<array{entry: StaffMember, until: DateTimeImmutable}>
     */
    public function live(Event $event, array $staff): array
    {
        $holders = $this->staffLinkTokenRepository->holdersOn($event);
        $live = [];

        foreach ($staff as $entry) {
            $until = isset($holders[$entry->getId()->toRfc4122()]) ? $this->window($entry)->until : null;

            if (null !== $until) {
                $live[] = ['entry' => $entry, 'until' => $until];
            }
        }

        return $live;
    }

    private function finished(Event $event, DateTimeImmutable $now): bool
    {
        return EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
    }

    private function audit(string $action, StaffMember $entry, User $by): void
    {
        $this->auditor->record($action, 'StaffMember', $entry->getId(), Actor::User, $by->getId(), $by->getName());
    }
}
