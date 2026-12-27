<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Interfaces\FollowsDeliveryInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Staff\ShiftNotice\Model\ShiftChange;
use App\Domain\Staff\ShiftNotice\Model\ShiftTold;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\StaffMember;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\ShiftChangeKind;
use App\Enum\UsageLine;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** By push (sc-4333), or by text to a person push cannot reach (sc-96965), never both: the audience decides which as it goes. */
final readonly class ShiftChangeNotice implements NotificationTypeInterface, FollowsDeliveryInterface, PaidTextInterface, UsageLineInterface
{
    public const string NAME = 'staff.shift_changed';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ToldShifts $toldShifts,
        private ShiftNoticeWording $shiftNoticeWording,
        private StaffRosterPublisher $staffRosterPublisher,
        private ShiftUrgency $shiftUrgency,
        private ShiftSnapshots $shiftSnapshots,
        private ShiftTexts $shiftTexts,
        private ShiftTextOutcomes $shiftTextOutcomes,
    ) {
    }

    public static function key(StaffMember $entry): string
    {
        return self::NAME . ':' . $entry->getId()->toRfc4122();
    }

    /** A delivery is written once for each source, so each notice to the same person needs its own; the person's id leads it, for the roster to group by. */
    public static function source(StaffMember $entry): string
    {
        return $entry->getId()->toRfc4122() . ':' . Uuid::v7()->toRfc4122();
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

    /** Held while the event is paused; once it is Finished, nothing waiting goes. */
    public function eventRule(): NotificationEventRule
    {
        return NotificationEventRule::Automatic;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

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

    /** Nothing differing from what they were told, an Unassign put back say, cancels it. One nothing can reach by then resolves to nobody, and the row keeps Changed since sent. */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        $entry = $this->entry($payload);

        return null !== $entry && [] !== $this->toldShifts->changesOf($entry);
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $entry = $this->entry($payloads[0]) ?? throw new LogicException('Its person left the roster after it was found still due.');
        $event = $entry->getEvent();
        $changes = $this->toldShifts->changesOf($entry);
        $lines = $this->shiftNoticeWording->lines($event, $changes, $recipient->locale);

        if (NotificationChannel::Sms === $channel) {
            $several = Iter\any($changes, static fn (ShiftChange $change): bool => $change->kind->isShiftLine() || ShiftChangeKind::NoShiftLeft === $change->kind);
            $rendered = $this->shiftTexts->rendered($event, $recipient, self::NAME, $several ? 'changed_several' : 'changed', ['date' => $this->shiftNoticeWording->day($this->day($entry), $recipient->locale)], $lines, $entry);
            $this->entityManager->flush();

            return $rendered;
        }

        return new RenderedNotification(
            $this->shiftNoticeWording->title($event, $changes, $recipient->locale),
            Str\join($lines, "\n"),
            $lines,
            Str\format('/app/events/%s/my-night', $event->getId()->toRfc4122()),
            notYetUrgent: !$this->shiftUrgency->isUrgent($this->shiftUrgency->startsOf($entry)),
        );
    }

    public function releaseAt(array $payload, string $number, DateTimeImmutable $now): ?DateTimeImmutable
    {
        $entry = $this->entry($payload);

        return null === $entry ? null : $this->shiftTexts->releaseAt($entry->getEvent(), $this->shiftUrgency->startsOf($entry), $number, $now);
    }

    public function waitsForCredits(): bool
    {
        return false;
    }

    /** Once a push has gone, what it said is what they were told, and the briefing's print is settled with it so the roster's Changed since sent clears; one not delivered leaves both as they were. A text waits for Twilio's report (ShiftTextOutcomes). */
    public function finished(array $payload, NotificationDeliveryStatus $status, ?Uuid $recipient = null, ?NotificationChannel $channel = null): void
    {
        $entry = $this->entry($payload);

        if (null === $entry) {
            return;
        }

        if (null !== $recipient && $recipient->equals($entry->getId())) {
            $this->shiftTextOutcomes->finished($entry, $status);
        } elseif (NotificationDeliveryStatus::Sent === $status) {
            $this->toldShifts->settled($entry);
            $this->entityManager->flush();
        }

        $this->staffRosterPublisher->publish($entry->getEvent());
    }

    /** The day a single change names: their soonest shift's as it now stands, or the event's first. */
    private function day(StaffMember $entry): string
    {
        $event = $entry->getEvent();
        $starts = Vec\sort(Vec\map($this->shiftSnapshots->of($entry)->shifts, static fn (array $times): string => ShiftTold::wall($times[0])->format('Y-m-d')));

        return $starts[0] ?? $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d');
    }

    /** @param array<string, mixed> $payload */
    private function entry(array $payload): ?StaffMember
    {
        $id = Type\shape(['staffMemberId' => Type\string()], true)->coerce($payload)['staffMemberId'];

        return $this->entityManager->find(StaffMember::class, $id);
    }
}
