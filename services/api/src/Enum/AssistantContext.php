<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\File;
use Psl\Hash;
use Psl\Str;
use Psl\Vec;

enum AssistantContext: string
{
    case Organiser = 'organiser';

    public const string DIRECTORY = __DIR__ . '/AssistantContext';

    /** @return non-empty-string */
    public function path(): string
    {
        return self::DIRECTORY . '/' . $this->value . '.md';
    }

    public function systemPrompt(): string
    {
        return Str\strip_suffix(File\read($this->path()), "\n");
    }

    /** @return list<PromptSection> the sections a turn in this context may add, in the order they are sent */
    public function sections(): array
    {
        return [] === $this->resourceTemplates()
            ? [PromptSection::Today, PromptSection::Language]
            : [PromptSection::Today, PromptSection::Language, PromptSection::LookingAt];
    }

    /** SHA-256 over this context's file and its sections' files, in that order, as they sit before any placeholder is filled (sc-3986). */
    public function promptVersion(): string
    {
        return Hash\hash(
            Str\join([File\read($this->path()), ...Vec\map($this->sections(), static fn (PromptSection $section): string => File\read($section->path()))], ''),
            Hash\Algorithm::Sha256,
        );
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
