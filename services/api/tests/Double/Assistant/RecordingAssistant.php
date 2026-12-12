<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\Tokens;
use Throwable;

/** Keeps the turn as it would have gone to the provider and counts the asks, and answers with what the test gives it (sc-3984), or fails as it is told to (sc-3989). */
final class RecordingAssistant implements AssistantInterface
{
    public ?Ask $asked = null;

    /** @var list<Setting> each setting asked, in order */
    public array $settings = [];

    public int $sent = 0;

    public function __construct(
        public string $answer = 'Noted.',
        public int $inputTokens = 0,
        public int $outputTokens = 0,
        public ?Throwable $failure = null,
    ) {
    }

    public function isEnabled(): bool
    {
        return true;
    }

    public function provider(): string
    {
        return 'recording';
    }

    public function chat(Ask $ask, Setting $setting): Answer
    {
        $this->asked = $ask;
        $this->settings[] = $setting;
        ++$this->sent;

        if (null !== $this->failure) {
            throw $this->failure;
        }

        return Answer::text($this->answer, new Tokens($this->inputTokens, $this->outputTokens));
    }
}
