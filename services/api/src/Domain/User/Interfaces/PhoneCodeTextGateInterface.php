<?php

declare(strict_types=1);

namespace App\Domain\User\Interfaces;

use App\Entity\TextableContact;
use App\Enum\TextPayer;

/** What a phone code's sends answer to besides sc-750's route: a cue link's code goes on the organisation's credits (sc-14611). An account's own number answers to nothing here. */
interface PhoneCodeTextGateInterface
{
    /** Whether the code may be texted now. `$whatsAppFailed`: WhatsApp said it could not deliver, rather than staying silent. */
    public function mayText(TextableContact $phone, bool $whatsAppFailed): bool;

    public function payer(TextableContact $phone): TextPayer;

    /** @return ?non-empty-string the status callback its text should carry, or null for none */
    public function statusCallback(TextableContact $phone): ?string;

    public function texted(TextableContact $phone, ?string $sid): void;

    /** The provider refused its text for good; false when the refusal is the caller's to answer. */
    public function textRefused(TextableContact $phone): bool;

    public function sentByWhatsApp(TextableContact $phone, string $messageId): void;

    /** Meta's report on any code's WhatsApp message, after sc-750's own use of it. */
    public function whatsAppReported(string $messageId, string $status): void;
}
