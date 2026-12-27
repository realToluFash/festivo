<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\User\Exception\WhatsAppRefused;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use App\Enum\WhatsAppCategory;
use Psl\Iter;
use RuntimeException;
use SensitiveParameter;

/** The suite's stand-in for WhatsApp: what would have been sent, numbers it refuses outright, and the category each template was approved in. */
final class RecordingWhatsAppSender implements WhatsAppSenderInterface, WhatsAppApprovalsInterface
{
    /** @var list<array{to: string, code: string, locale: string, id: string}> */
    public array $sent = [];

    /** @var list<string> */
    public array $refused = [];

    public int $refusedWith = 400;

    /** @var list<array{to: string, message: WhatsAppTemplateMessage, id: string}> */
    public array $templates = [];

    /** @var list<array{to: string, text: string, id: string}> */
    public array $sessionTexts = [];

    /** @var array<string, array<string, WhatsAppCategory>> by template, then locale; a template not named here is approved as utility in every locale */
    public array $approved = [];

    /** @var list<string> */
    public array $unavailableApprovals = [];

    public function approvedCategories(string $template): array
    {
        if (Iter\contains($this->unavailableApprovals, $template)) {
            throw new RuntimeException('The approval lookup timed out.');
        }

        if (!isset($this->approved[$template]) && Iter\contains(['soirely_invitation_answers', 'soirely_invitation_answers_no_date', 'soirely_guest_reminder_no_reply', 'soirely_guest_reminder_not_sure_yet'], $template)) {
            return [];
        }

        return $this->approved[$template] ?? ['en' => WhatsAppCategory::Utility, 'es' => WhatsAppCategory::Utility, 'fr' => WhatsAppCategory::Utility, 'pt' => WhatsAppCategory::Utility];
    }

    public function sendCode(string $to, #[SensitiveParameter] string $code, string $locale): string
    {
        if (Iter\contains($this->refused, $to)) {
            throw new RuntimeException('WhatsApp refused the message.');
        }

        $id = 'wamid.' . Iter\count($this->sent);
        $this->sent[] = ['to' => $to, 'code' => $code, 'locale' => $locale, 'id' => $id];

        return $id;
    }

    public function sendTemplate(string $to, WhatsAppTemplateMessage $message): string
    {
        if (Iter\contains($this->refused, $to)) {
            throw new RuntimeException('WhatsApp refused the message.');
        }

        $id = 'wamid.template.' . Iter\count($this->templates);
        $this->templates[] = ['to' => $to, 'message' => $message, 'id' => $id];

        return $id;
    }

    /** @var list<array{from: string, userId: string, text: string}> */
    public array $repliesToUserIds = [];

    public function replyToUserId(string $phoneNumberId, string $userId, string $text): string
    {
        if (Iter\contains($this->refused, $userId)) {
            throw new WhatsAppRefused($this->refusedWith);
        }

        $this->repliesToUserIds[] = ['from' => $phoneNumberId, 'userId' => $userId, 'text' => $text];

        return 'wamid.reply.' . Iter\count($this->repliesToUserIds);
    }

    /** @var list<string> */
    public array $read = [];

    public function markRead(string $messageId): void
    {
        $this->read[] = $messageId;
    }

    public function sendSessionText(string $to, string $text): string
    {
        if (Iter\contains($this->refused, $to)) {
            throw new RuntimeException('WhatsApp refused the message.');
        }

        $id = 'wamid.session.' . Iter\count($this->sessionTexts);
        $this->sessionTexts[] = ['to' => $to, 'text' => $text, 'id' => $id];

        return $id;
    }
}
