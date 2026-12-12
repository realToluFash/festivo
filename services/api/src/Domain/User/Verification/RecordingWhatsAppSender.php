<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
use App\Domain\User\Interfaces\WhatsAppSenderInterface;
use Psl\Iter;
use RuntimeException;
use SensitiveParameter;

/** The suite's stand-in for WhatsApp: what would have been sent, and numbers it refuses outright. */
final class RecordingWhatsAppSender implements WhatsAppSenderInterface
{
    /** @var list<array{to: string, code: string, locale: string, id: string}> */
    public array $sent = [];

    /** @var list<string> */
    public array $refused = [];

    /** @var list<array{to: string, message: WhatsAppTemplateMessage, id: string}> */
    public array $templates = [];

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
}
