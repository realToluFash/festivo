<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use App\Domain\Messaging\Interfaces\ChannelSenderInterface;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use Closure;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** The push channel in the suite: keeps what would have gone to the member's devices. */
final class RecordingPushSender implements ChannelSenderInterface
{
    /** @var list<array{delivery: string, recipient: Recipient, category: NotificationCategory, notification: RenderedNotification, collapseKey: ?string}> */
    public array $sent = [];

    /** Asked before each push: a throwable it returns is what the push service refused with. */
    public ?Closure $refusing = null;

    public function channel(): NotificationChannel
    {
        return NotificationChannel::Push;
    }

    public function send(Uuid $deliveryId, Recipient $recipient, NotificationCategory $category, RenderedNotification $notification, ?string $collapseKey = null): ?string
    {
        $refusal = null === $this->refusing ? null : ($this->refusing)($recipient);

        if ($refusal instanceof Throwable) {
            throw $refusal;
        }

        $this->sent[] = ['delivery' => $deliveryId->toRfc4122(), 'recipient' => $recipient, 'category' => $category, 'notification' => $notification, 'collapseKey' => $collapseKey];

        return 'push-' . $deliveryId->toRfc4122();
    }
}
