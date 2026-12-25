<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use DateInterval;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** One waiting receipt per guest (sc-4328): each change schedules it again under the guest's key, which replaces the one waiting, so it goes 5 minutes after the last change. */
final readonly class ReplyReceipts
{
    public const string QUIET_FOR = 'PT5M';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private ClockInterface $clock,
    ) {
    }

    public static function key(Guest $guest): string
    {
        return ReplyReceipt::NAME . ':' . $guest->getId()->toRfc4122();
    }

    public function cancel(Guest $guest): void
    {
        $this->notificationScheduler->cancel(self::key($guest));
    }

    /** @param bool $byHost the change was a reply a host recorded (sc-3787), which the email then says */
    public function changed(Guest $guest, bool $byHost): void
    {
        $event = $guest->getEvent();
        $this->notificationScheduler->schedule(
            ReplyReceipt::NAME,
            self::key($guest),
            $guest->getId()->toRfc4122() . ':' . Uuid::v7()->toRfc4122(),
            Trigger::at($this->clock->now()->add(new DateInterval(self::QUIET_FOR))),
            GuestAudienceResolver::audience($event->getId(), GuestMessage::CHOSEN, [$guest->getId()->toRfc4122()]),
            ['eventId' => $event->getId()->toRfc4122(), 'guestId' => $guest->getId()->toRfc4122(), 'byHost' => $byHost],
            $event,
        );
    }
}
