<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Entity\VerificationChallenge;
use App\Enum\GuestChannel;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Enum\WhatsAppCategory;
use Symfony\Contracts\Translation\TranslatorInterface;

/** What a cue link's code and texts are set aside at (sc-14611): one WhatsApp message, or the code's SMS parts and 3 parts for each text, the most one can cost (sc-3946). */
final readonly class CueTextUses
{
    public const int TEXT_PARTS = 3;

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    public function code(GuestChannel $channel, string $country, string $locale): MeteredUse
    {
        return GuestChannel::WhatsApp === $channel
            ? new MeteredUse(UsageKind::WhatsApp, 1, $country, WhatsAppCategory::Utility, line: UsageLine::Cues)
            : new MeteredUse(UsageKind::Sms, $this->codeParts($locale), $country, line: UsageLine::Cues);
    }

    public function text(GuestChannel $channel, string $country): MeteredUse
    {
        return GuestChannel::WhatsApp === $channel
            ? new MeteredUse(UsageKind::WhatsApp, 1, $country, WhatsAppCategory::Utility, line: UsageLine::Cues)
            : new MeteredUse(UsageKind::Sms, self::TEXT_PARTS, $country, line: UsageLine::Cues);
    }

    /** @return int<1, max> the code's text is the same length whatever its digits */
    public function codeParts(string $locale): int
    {
        return SmsSegmentCounter::count($this->translator->trans('verification.text', [
            '{code}' => '000000',
            '{minutes}' => (string) VerificationChallenge::LIFETIME_MINUTES,
        ], 'emails', $locale))->parts;
    }
}
