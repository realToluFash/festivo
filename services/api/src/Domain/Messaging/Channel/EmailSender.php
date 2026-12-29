<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Channel;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\Interfaces\ChannelSenderInterface;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\MailStream;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use Psl\Str;
use Symfony\Component\Mailer\Bridge\Postmark\Transport\MessageStreamHeader;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** SMTP takes no idempotency key, so the delivery id is the Message-ID: a second send of one delivery is the same message to the receiving end. */
final readonly class EmailSender implements ChannelSenderInterface
{
    private const int POSTMARK_INACTIVE_RECIPIENT = 406;

    public function __construct(
        private MailerInterface $mailer,
        private string $mailFrom,
        private MemberEmailHtml $memberEmailHtml,
    ) {
    }

    public function channel(): NotificationChannel
    {
        return NotificationChannel::Email;
    }

    public function send(Uuid $deliveryId, Recipient $recipient, NotificationCategory $category, RenderedNotification $notification, ?string $collapseKey = null): ?string
    {
        $address = $recipient->emailAddress ?? throw new Unreachable('No email address.');
        $messageId = $deliveryId->toRfc4122() . '@notifications.soirely';
        $email = new Email()
            ->from(null === $notification->senderName ? Address::create($this->mailFrom) : new Address(Address::create($this->mailFrom)->getAddress(), $notification->senderName))
            ->to($address)
            ->subject($notification->subject)
            ->text($notification->body);

        if (null !== $notification->replyTo) {
            $email->replyTo($notification->replyTo);
        }

        // A guest's email other than the invitation stays plain text until a design draws it (sc-99470).
        $html = $notification->html ?? (NotificationAudienceKind::Guest === $recipient->kind ? null : $this->memberEmailHtml->of($notification, $recipient->locale));

        if (null !== $html) {
            $email->html($html);
        }

        $email->getHeaders()->addIdHeader('Message-ID', $messageId);
        // Postmark returns it as Metadata.delivery in its webhooks, which is how a report finds its delivery (MailWebhook).
        $email->getHeaders()->add(new MetadataHeader('delivery', $deliveryId->toRfc4122()));
        $email->getHeaders()->add(new MessageStreamHeader(MailStream::of($recipient->kind, $notification->accountMail)->value));

        if (null !== $notification->unsubscribe) {
            $email->getHeaders()->addTextHeader('List-Unsubscribe', '<' . $notification->unsubscribe . '>');
            $email->getHeaders()->addTextHeader('List-Unsubscribe-Post', 'List-Unsubscribe=One-Click');
        }

        if (null !== $notification->attachment) {
            $email->attach($notification->attachment->content, $notification->attachment->name, $notification->attachment->contentType);
        }

        try {
            $this->mailer->send($email);
        } catch (TransportExceptionInterface $refused) {
            // Postmark's error 406, an inactive recipient: "… marked as inactive. Found inactive addresses: …". The worker takes it as Not sent only for a guest's message.
            if (self::POSTMARK_INACTIVE_RECIPIENT === $refused->getCode() || Str\contains_ci($refused->getMessage(), 'marked as inactive')) {
                throw Unreachable::providerBlocked($refused);
            }

            throw $refused;
        }

        return $messageId;
    }
}
