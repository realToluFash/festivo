<?php

declare(strict_types=1);

namespace App\Domain\User\Interfaces;

use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use SensitiveParameter;

interface WhatsAppSenderInterface
{
    /**
     * An authentication-template message carrying the code, in the person's language.
     *
     * @param non-empty-string $to E.164
     *
     * @return string the provider's message id, which its delivery reports name
     */
    public function sendCode(string $to, #[SensitiveParameter] string $code, string $locale): string;

    /**
     * An approved template outside the 24-hour window (sc-110578), within the notification worker's per-call limit.
     *
     * @param non-empty-string $to E.164
     *
     * @return string the provider's message id, which its status webhook names
     */
    public function sendTemplate(string $to, WhatsAppTemplateMessage $message): string;

    /** @param non-empty-string $to E.164 */
    public function sendSessionText(string $to, string $text): string;

    /**
     * Free text to a WhatsApp ID, for a sender whose number Meta left out (sc-206510), from the Soirely number they wrote to.
     *
     * @return string the provider's message id
     */
    public function replyToUserId(string $phoneNumberId, string $userId, string $text): string;

    public function markRead(string $messageId): void;
}
