<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMail;
use App\Domain\Messaging\Sms\SmsKeywordReader;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\SmsKeywordAction;

/** Puts what reaches Soirely by email, text or WhatsApp on the guest it came from (sc-3976). A text or WhatsApp message from a number on no guest record is not kept; its keyword was already acted on. */
final readonly class InboundReceiver
{
    public function __construct(
        private EventReplyAddresses $eventReplyAddresses,
        private InboundMatcher $inboundMatcher,
        private InboundRecorder $inboundRecorder,
    ) {
    }

    /** Mail to a token that names no event is dropped, never Not matched. */
    public function mail(InboundMail $mail): void
    {
        $eventId = $this->eventReplyAddresses->eventOf($mail->token);

        if (null === $eventId) {
            return;
        }

        $this->inboundRecorder->record($this->inboundMatcher->byAddress($eventId, $mail->from), InboundChannel::Email, InboundKind::Message, $mail->from, $mail->body, $mail->attachments, null === $mail->providerId ? null : self::mailId($mail->providerId));
    }

    public function hasMail(string $providerId): bool
    {
        return $this->inboundRecorder->has(self::mailId($providerId));
    }

    public function text(string $from, string $body, ?string $providerId): void
    {
        $this->phone(InboundChannel::Texts, $from, $body, 0, null === $providerId ? null : 'sms:' . $providerId);
    }

    /** Anything but text arrives without its media, counted as one attachment not kept. */
    public function whatsApp(string $from, ?string $body, ?string $providerId, ?string $quotedId): void
    {
        $this->phone(InboundChannel::WhatsApp, $from, $body ?? '', null === $body ? 1 : 0, null === $providerId ? null : 'whatsapp:' . $providerId, $quotedId);
    }

    private static function mailId(string $providerId): string
    {
        return 'email:' . $providerId;
    }

    private function phone(InboundChannel $channel, string $from, string $body, int $attachments, ?string $providerId, ?string $quotedId = null): void
    {
        $match = $this->inboundMatcher->byNumber($from, $channel, $quotedId);

        if (null === $match) {
            return;
        }

        $keyword = SmsKeywordReader::read($body);
        $kind = match ($keyword?->action) {
            SmsKeywordAction::Stop => InboundKind::Stopped,
            SmsKeywordAction::Start => InboundChannel::Texts === $channel ? InboundKind::Started : InboundKind::Message,
            SmsKeywordAction::Help => InboundChannel::Texts === $channel ? null : InboundKind::Message,
            null => InboundKind::Message,
        };

        if (null !== $kind) {
            $this->inboundRecorder->record($match, $channel, $kind, $from, $body, $attachments, $providerId);
        }
    }
}
