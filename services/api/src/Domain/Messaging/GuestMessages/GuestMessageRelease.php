<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Interfaces\ReleasesDueInterface;
use App\Entity\GuestMessage;
use App\Enum\ScheduledNotificationStatus;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** The worker's hand-off for a host's message that waited (sc-3963): it goes through the sender, or is recorded as never going. */
final readonly class GuestMessageRelease implements ReleasesDueInterface
{
    public function __construct(
        private GuestMessageSender $guestMessageSender,
        private GuestMessagesChanged $guestMessagesChanged,
        private Connection $connection,
    ) {
    }

    public function types(): array
    {
        return [GuestMessageDue::COUNTDOWN, GuestMessageDue::LATER];
    }

    public function prepareRelease(string $sourceId, DateTimeImmutable $now): Closure
    {
        $approvals = $this->guestMessageSender->dueInvitationApprovals($sourceId);

        return function () use ($sourceId, $now, $approvals): void {
            $this->guestMessageSender->release($sourceId, $now, $approvals);
            $this->changed($sourceId);
        };
    }

    public function stopped(string $sourceId, ScheduledNotificationStatus $status, DateTimeImmutable $now): void
    {
        $this->guestMessageSender->stopped($sourceId, ScheduledNotificationStatus::TooLate === $status ? GuestMessage::TOO_LATE : GuestMessage::EVENT_FINISHED, $now);
        $this->changed($sourceId);
    }

    public function messagesStopped(string $sourceId, DateTimeImmutable $now): void
    {
        $this->guestMessageSender->stopped($sourceId, GuestMessage::MESSAGES_STOPPED, $now);
        $this->changed($sourceId);
    }

    private function changed(string $messageId): void
    {
        $eventId = $this->connection->fetchOne('SELECT event_id FROM guest_messages WHERE id = :id', ['id' => $messageId]);

        if (false !== $eventId) {
            $this->guestMessagesChanged->onEvent(Type\string()->coerce($eventId));
        }
    }
}
