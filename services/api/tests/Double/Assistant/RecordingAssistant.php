<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;

/** Keeps the turn as it would have gone to the provider, and answers with what the test gives it (sc-3984). */
final class RecordingAssistant implements AssistantInterface
{
    public ?Ask $asked = null;

    public function __construct(public string $answer = 'Noted.')
    {
    }

    public function isEnabled(): bool
    {
        return true;
    }

    public function provider(): string
    {
        return 'recording';
    }

    public function model(): string
    {
        return 'recording';
    }

    public function chat(Ask $ask): Answer
    {
        $this->asked = $ask;

        return Answer::text($this->answer);
    }
}
