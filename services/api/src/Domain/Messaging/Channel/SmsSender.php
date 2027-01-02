<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Channel;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\Interfaces\ChannelSenderInterface;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\User\Exception\TextMessageRefused;
use App\Domain\User\Interfaces\TextMessageSenderInterface;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Uid\Uuid;

/** A text through Twilio on the organisations' account, from the sender its number's country takes (SmsSenders, named by the notice), with the status callback that reports it. */
final readonly class SmsSender implements ChannelSenderInterface
{
    public function __construct(
        private TextMessageSenderInterface $organisationTexts,
        #[Autowire(env: 'DEFAULT_URI')]
        private string $apiOrigin,
        private LoggerInterface $logger,
    ) {
    }

    public function channel(): NotificationChannel
    {
        return NotificationChannel::Sms;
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

        $from = $notification->senderName;

        try {
            return $this->organisationTexts->send($number, $notification->body, Str\trim_right($this->apiOrigin, '/') . '/api/webhooks/sms/status', '' === $from ? null : $from);
        } catch (TextMessageRefused $refused) {
            if (!$refused->isFinal()) {
                throw $refused;
            }

            $this->logger->warning('A text was refused for good with {status}.', ['delivery' => $deliveryId->toRfc4122(), 'status' => $refused->status, 'code' => $refused->providerCode]);

            throw new Unreachable($refused->getMessage(), previous: $refused, providerCode: $refused->providerCode);
        }
    }
}
