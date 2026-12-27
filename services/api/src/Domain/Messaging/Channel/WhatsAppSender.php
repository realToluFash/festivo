<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Channel;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\Interfaces\ChannelSenderInterface;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** A WhatsApp message through Meta's Cloud API (sc-110578), always as the approved template the notice names: Soirely sends nothing else outside the 24-hour window. */
final readonly class WhatsAppSender implements ChannelSenderInterface
{
    public function __construct(
        private WhatsAppSenderInterface $whatsAppSender,
    ) {
    }

    public function channel(): NotificationChannel
    {
        return NotificationChannel::WhatsApp;
    }

    public function send(
        Uuid $deliveryId,
        Recipient $recipient,
        NotificationCategory $category,
        RenderedNotification $notification,
        ?string $collapseKey = null,
    ): ?string {
        $number = $recipient->emailAddress;

        if (null === $number || '' === $number) {
            throw new Unreachable('No mobile number.');
        }

        if ($notification->whatsAppSession) {
            return $this->whatsAppSender->sendSessionText($number, $notification->body);
        }

        return $this->whatsAppSender->sendTemplate($number, $notification->whatsApp ?? throw new LogicException('A WhatsApp message goes only as an approved template.'));
    }
}
