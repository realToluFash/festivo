<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use App\Enum\UsageLine;
use DateInterval;
use DateTimeImmutable;
use LogicException;
use Symfony\Component\DependencyInjection\Attribute\Exclude;
use Symfony\Component\Uid\Uuid;

/** A host's message waiting to go (sc-3963): the ten seconds after Send, or a Later time. GuestMessageRelease writes its deliveries when it is due, so it is never rendered itself. */
#[Exclude]
final readonly class GuestMessageDue implements NotificationTypeInterface, UsageLineInterface
{
    public const string COUNTDOWN = 'guests.host_message_countdown';

    public const string LATER = 'guests.host_message_later';

    /** Past its time by this, a Later message is Not sent: too late, sc-3932's limit for a held host message. */
    public const string TOO_LATE_AFTER = 'PT48H';

    public const int TOO_LATE_AFTER_HOURS = 48;

    public function __construct(
        private string $name,
    ) {
    }

    public function name(): string
    {
        return $this->name;
    }

    public function audienceKind(): NotificationAudienceKind
    {
        return NotificationAudienceKind::Guest;
    }

    public function category(): NotificationCategory
    {
        return NotificationCategory::Messages;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Urgent;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email];
    }

    /** The ten seconds go as Send does, while paused too (sc-3942); a Later message waits for the event. */
    public function eventRule(): NotificationEventRule
    {
        return self::LATER === $this->name ? NotificationEventRule::ScheduledHostMessage : NotificationEventRule::HostMessage;
    }

    public function canBeSwitchedOff(): bool
    {
        return false;
    }

    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable
    {
        return self::LATER === $this->name ? $dueAt->add(new DateInterval(self::TOO_LATE_AFTER)) : null;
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
        return true;
    }

    public function usageLine(array $payload): UsageLine
    {
        return UsageLine::Guests;
    }

    public function isGuestMessage(): bool
    {
        return true;
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return true;
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        throw new LogicException('A due guest message is released into GuestMessageNotice deliveries, never sent itself.');
    }
}
