<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Staff\Attendance\ClockWindow;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use App\Repository\ShiftAttendanceRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The end-of-shift reminder (sc-12923): one a person for each shift, 15 minutes after its scheduled end, only while they are still clocked in to it. By push, or by text to one push cannot reach, at any hour, whether the event is Live, Paused or Finished. */
final readonly class ClockOutReminderNotice implements NotificationTypeInterface, PaidTextInterface, UsageLineInterface
{
    public const string NAME = 'staff.clock_out_reminder';

    private const string TEXT = 'clock_out';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ShiftAttendanceRepository $shiftAttendanceRepository,
        private ShiftTexts $shiftTexts,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    public static function key(StaffMember $entry, StaffShift $shift): string
    {
        return self::NAME . ':' . $entry->getId()->toRfc4122() . ':' . $shift->getId()->toRfc4122();
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Staff;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::EventDay;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Push, NotificationChannel::Sms];
    }

    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::ClockedIn;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    /** The planner passes the clock card's limit, which only the shift knows. */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return null;
    }

    public function carriesCode(): bool
    {
        return false;
    }

    public function supersedesEarlier(): bool
    {
        return false;
    }

    public function reachesSuppressed(): bool
    {
        return false;
    }

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Briefing;
    }

    public function isGuestMessage(): bool
    {
        return false;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    /** Read again when it goes, as sc-234 reads it with the organiser's corrections: the switch on, the person still on the shift, and still clocked in to it with its clock card not yet gone. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $found = $this->found($payload);

        if (null === $found) {
            return false;
        }

        [$entry, $shift] = $found;

        return $entry->getEvent()->remindsStaff()
            && ClockWindow::stillOn($shift, $this->shiftAttendanceRepository->findOneOn($shift, $entry), $this->clock->now());
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        [$entry] = $this->found($payloads[0]) ?? throw new LogicException('Its person or shift went after it was found still due.');
        $event = $entry->getEvent();

        if (NotificationChannel::Sms === $channel) {
            $rendered = $this->shiftTexts->rendered($event, $recipient, self::NAME, self::TEXT, [], [], $entry, linkInWords: true);
            $this->entityManager->flush();

            return $rendered;
        }

        $body = $this->translator->trans('staff.clock_out_reminder.body', [], 'messages', $recipient->locale);

        return new RenderedNotification(
            $this->translator->trans('staff.clock_out_reminder.title', ['event' => $event->getName()], 'messages', $recipient->locale),
            $body,
            [$body],
            Str\format('/app/events/%s/my-night', $event->getId()->toRfc4122()),
        );
    }

    /** Never held for quiet hours: it goes only to one still clocked in at work, about their own open record (Groomed, 13 Dec). */
    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        return null;
    }

    public function waitsForCredits(): bool
    {
        return false;
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array{StaffMember, StaffShift}|null with the person still on the shift
     */
    private function found(array $payload): ?array
    {
        $ids = Type\shape(['staffMemberId' => Type\string(), 'shiftId' => Type\string()], true)->coerce($payload);
        $entry = $this->entityManager->find(StaffMember::class, $ids['staffMemberId']);
        $shift = $this->entityManager->find(StaffShift::class, $ids['shiftId']);

        if (null === $entry || null === $shift || !Iter\contains($shift->getPeople(), $entry)) {
            return null;
        }

        return [$entry, $shift];
    }
}
