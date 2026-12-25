<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Identity;

use App\Domain\Messaging\Conversations\InboundReceiver;
use App\Domain\Messaging\Sms\SmsKeywordReader;
use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationAnswers;
use App\Enum\SmsKeywordAction;
use DateTimeImmutable;

/** What a sender whose number Meta left out wrote or tapped (sc-206510): treated as from the number a receipt verified, and otherwise as nobody's, except a STOP. */
final readonly class NumberlessReceiver
{
    public function __construct(
        private WhatsAppIdentities $whatsAppIdentities,
        private UnmatchedStopAnswerer $unmatchedStopAnswerer,
        private InboundReceiver $inboundReceiver,
        private WhatsAppInvitationAnswers $invitationAnswers,
    ) {
    }

    public function tapped(WhatsAppUserId $userId, string $reference, string $providerId, ?int $stamp, ?string $quotedId): void
    {
        $number = $this->whatsAppIdentities->numberOfTap($userId, $reference, $quotedId);

        if (null !== $number) {
            $this->invitationAnswers->accept($number, $reference, $providerId, $stamp);
        }
    }

    /** @param ?string $body null for anything but text */
    public function wrote(WhatsAppUserId $userId, string $phoneNumberId, ?string $body, ?string $providerId, ?string $quotedId, DateTimeImmutable $at): void
    {
        $keyword = SmsKeywordReader::read($body ?? '');
        $stops = null !== $keyword && SmsKeywordAction::Stop === $keyword->action;
        $number = $stops ? $this->whatsAppIdentities->stop($userId, $providerId, $at) : $this->whatsAppIdentities->numberOf($userId);

        if (null !== $number) {
            $this->inboundReceiver->whatsApp($number, $body, $providerId, $quotedId);
        } elseif ($stops) {
            // Answers only a STOP still kept: one that stopped cue texts, or that Meta sent again, has none.
            $this->unmatchedStopAnswerer->answer($userId, $phoneNumberId, $keyword->language ?? 'en', $at);
        }
    }
}
