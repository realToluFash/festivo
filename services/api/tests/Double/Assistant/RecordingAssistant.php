<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\Tokens;
use App\AI\Model\ToolCall;
use Psl\Regex;
use Throwable;

/** Keeps the turn as it would have gone to the provider and counts the asks, and answers with what the test gives it (sc-3984), or fails as it is told to (sc-3989); to a stream it writes its answer a word at a time, and a Stop keeps its tokens (sc-3988). */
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
        public ?ToolCall $call = null,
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

    public function chat(Ask $ask, Setting $setting, ?FragmentWriterInterface $writer = null): Answer
    {
        $this->asked = $ask;
        $this->settings[] = $setting;
        ++$this->sent;

        if (null !== $this->failure) {
            throw $this->failure;
        }

        $tokens = new Tokens($this->inputTokens, $this->outputTokens);

        if (null !== $this->call) {
            return Answer::call($this->call, $tokens);
        }

        if (null !== $writer) {
            try {
                foreach (Regex\split($this->answer, '/(?<= )/') as $word) {
                    $writer->write($word);
                }
            } catch (TurnStopped $e) {
                throw $e->withTokens($tokens);
            }
        }

        return Answer::text($this->answer, $tokens);
    }
}
