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
    case Overview = 'overview';
    case Seating = 'seating';
    case Messages = 'messages';
    case Schedule = 'schedule';
    case Budget = 'budget';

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
        return match (true) {
            [] === $this->resourceTemplates() => [PromptSection::Today, PromptSection::Language],
            $this->saysWhatItCannotSee() => [PromptSection::Today, PromptSection::Language, PromptSection::LookingAt, PromptSection::NotShown],
            default => [PromptSection::Today, PromptSection::Language, PromptSection::LookingAt],
        };
    }

    /** Whether a turn tells the model which of this context's resources, and which of their fields, the person's access left out, so an answer says so rather than guessing (sc-3992, Decided, 19 Oct). */
    public function saysWhatItCannotSee(): bool
    {
        return match ($this) {
            self::Organiser, self::Seating, self::Messages, self::Schedule, self::Budget => false,
            self::Overview => true,
        };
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
            self::Overview => [
                'soirely://events/{eventId}',
                'soirely://events/{eventId}/guests/counts',
                'soirely://events/{eventId}/seating-numbers',
                'soirely://events/{eventId}/timeline',
                'soirely://events/{eventId}/messages/counts',
                'soirely://events/{eventId}/budget/totals',
            ],
            self::Seating => ['soirely://events/{eventId}', 'soirely://events/{eventId}/seating-plan', 'soirely://events/{eventId}/seating-plan/without-seat'],
            self::Messages => ['soirely://events/{eventId}'],
            self::Schedule => ['soirely://events/{eventId}', 'soirely://events/{eventId}/schedule'],
            self::Budget => ['soirely://events/{eventId}', 'soirely://events/{eventId}/budget', 'soirely://events/{eventId}/budget/history'],
        };
    }

    /** Whether guests reach the model in this context with sc-3777's need codes: only where they do a job, such as counts for catering (sc-3984, GDPR Art. 9). Seating sends none of them: its own resource sends the two access codes the room can answer (sc-3993), and Schedule reads no guests at all (sc-3995). A draft needs none, and reads no guest (sc-3994). */
    public function readsNeedCodes(): bool
    {
        return match ($this) {
            self::Organiser, self::Overview => true,
            self::Seating, self::Messages, self::Schedule, self::Budget => false,
        };
    }

    /**
     * A row changes only with an evaluation report in the same pull request (sc-3987); the fallback is always another tier.
     *
     * @return array{primary: array{string, Effort}, fallback: array{string, Effort}, timeoutSeconds: positive-int}
     */
    public function models(): array
    {
        return match ($this) {
            // sc-141594's report: #153143, recomputed in #154324 (sc-3987, "Decided, 12 Dec").
            self::Organiser => ['primary' => ['claude-haiku-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::Low], 'timeoutSeconds' => 20],
            // sc-3992's report, in its pull request.
            self::Overview => ['primary' => ['claude-haiku-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::Low], 'timeoutSeconds' => 20],
            // sc-3987's table, "Decided, 21 Oct".
            self::Seating => ['primary' => ['claude-opus-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::High], 'timeoutSeconds' => 90],
            // sc-3987's table, "Decided, 21 Oct".
            self::Messages => ['primary' => ['claude-sonnet-5-5', Effort::Medium], 'fallback' => ['claude-opus-5-5', Effort::Low], 'timeoutSeconds' => 30],
            // sc-3987's table, "Decided, 21 Oct": Run of show.
            self::Schedule => ['primary' => ['claude-opus-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::High], 'timeoutSeconds' => 60],
            // sc-3987's table, its Decided 21 Oct (sc-108).
            self::Budget => ['primary' => ['claude-sonnet-5-5', Effort::Medium], 'fallback' => ['claude-opus-5-5', Effort::Low], 'timeoutSeconds' => 30],
        };
    }

    /** The longest a turn can take: the primary timing out, then the fallback taking all of its own time. */
    public function worstCaseSeconds(): int
    {
        return 2 * $this->models()['timeoutSeconds'];
    }

    public function usageFeature(): string
    {
        return match ($this) {
            self::Organiser => 'assistant.organiser',
            self::Overview => 'assistant.overview',
            self::Seating => 'assistant.seating',
            self::Messages => 'assistant.messages',
            self::Schedule => 'assistant.schedule',
            self::Budget => 'assistant.budget',
        };
    }
}
