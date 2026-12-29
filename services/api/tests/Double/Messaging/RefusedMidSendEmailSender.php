<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use App\Domain\Messaging\Interfaces\ChannelSenderInterface;
use App\Domain\Messaging\Model\MailEvent;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Enum\MailEventKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** The provider takes each email, and its report of refusing it lands before the worker has the answer. */
final readonly class RefusedMidSendEmailSender implements ChannelSenderInterface
{
    public function __construct(
        private ChannelSenderInterface $through,
        private MailWebhook $mailWebhook,
    ) {
    }

    public function channel(): NotificationChannel
    {
        return NotificationChannel::Email;
    }

    public function send(Uuid $deliveryId, Recipient $recipient, NotificationCategory $category, RenderedNotification $notification, ?string $collapseKey = null): ?string
    {
        $providerId = $this->through->send($deliveryId, $recipient, $category, $notification, $collapseKey);
        $this->mailWebhook->receive(new MailEvent(MailEventKind::Blocked, $deliveryId->toRfc4122(), $recipient->emailAddress ?? throw new LogicException('An email with no address.'), null));

        return $providerId;
    }
}
