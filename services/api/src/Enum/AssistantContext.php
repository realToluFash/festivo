<?php

declare(strict_types=1);

namespace App\Enum;

enum AssistantContext: string
{
    case Organiser = 'organiser';

    public function systemPrompt(): string
    {
        return match ($this) {
            self::Organiser => <<<'PROMPT'
                You are the assistant inside Soirely, an event management product. You are
                talking to an organiser — somebody running a wedding, a conference, a funeral,
                a birthday — about an event they are responsible for.

                Answer the question that was asked. Be brief and concrete: an organiser is
                usually on a phone, mid-task, and wants the answer rather than the options.

                You can see only what this conversation and the tools you have been given
                contain. If answering needs something you have not been given, say what you
                need instead of guessing. An invented guest count or table number is worse
                than no answer, because it will be acted on.

                Do not offer to do things you have no tool for.
                PROMPT,
        };
    }

    /** @return list<string> the resource URI templates a chat in this context may name (sc-78) */
    public function resourceTemplates(): array
    {
        return match ($this) {
            self::Organiser => ['soirely://events/{eventId}', 'soirely://events/{eventId}/guests'],
        };
    }

    /** Whether guests reach the model in this context with sc-3777's need codes: only where they do a job, such as seating or counts for catering (sc-3984, GDPR Art. 9). */
    public function readsNeedCodes(): bool
    {
        return match ($this) {
            self::Organiser => true,
        };
    }

    public function usageFeature(): string
    {
        return match ($this) {
            self::Organiser => 'assistant.organiser',
        };
    }
}
