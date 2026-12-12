<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\ToolCall;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Regex;
use Psl\Str;

final readonly class ScriptedAssistant implements AssistantInterface
{
    /** Ten sentences written a word at a time at this pace take about thirty seconds, time to press Stop part way (sc-3988). */
    private const string LONG_SENTENCE = 'This is a long scripted answer, written slowly so that it can be stopped part way. ';
    private const int LONG_SENTENCES = 10;
    private const int LONG_PACE_MS = 200;

    public function __construct(private Availability $availability)
    {
    }

    public function isEnabled(): bool
    {
        return $this->availability->isEnabled();
    }

    public function provider(): string
    {
        return Availability::STAND_IN;
    }

    /** `!busy-primary` fails the primary; `!slow-primary` runs it out of time, then the fallback answers a second short of its own (sc-3987); `!long` streams slowly enough to Stop (sc-3988). */
    public function chat(Ask $ask, Setting $setting, ?FragmentWriterInterface $writer = null): Answer
    {
        $message = Str\trim($ask->lastUserMessage() ?? '');
        [$directive, $argument] = $this->directive($message);
        $onPrimary = $setting->model === Setting::primary($ask->context)->model;

        return match (true) {
            '!refuse' === $directive => throw new AssistantRefused('assistant.refused'),
            '!busy' === $directive => throw new AssistantUnavailable('The assistant is busy. Please try again.', retryAfter: $argument),
            '!busy-primary' === $directive && $onPrimary => throw new AssistantUnavailable('The assistant is busy. Please try again.'),
            '!slow-primary' === $directive => $this->slow($ask, $setting, $onPrimary, $message, $writer),
            '!fail' === $directive => throw new AssistantFailed('A scripted failure.'),
            '!tool' === $directive => $this->toolCall($ask, $argument),
            '!long' === $directive => $this->written(Str\trim(Str\repeat(self::LONG_SENTENCE, self::LONG_SENTENCES)), $writer, self::LONG_PACE_MS),
            default => $this->written($this->reply($ask, $setting, $message), $writer, 0),
        };
    }

    private function written(string $reply, ?FragmentWriterInterface $writer, int $paceMs): Answer
    {
        if (null !== $writer) {
            foreach (Regex\split($reply, '/(?<= )/') as $word) {
                if ($paceMs > 0) {
                    Async\sleep(Duration::milliseconds($paceMs));
                }

                $writer->write($word);
            }
        }

        return Answer::text($reply);
    }

    private function slow(Ask $ask, Setting $setting, bool $onPrimary, string $message, ?FragmentWriterInterface $writer): Answer
    {
        if ($onPrimary) {
            Async\sleep(Duration::seconds($setting->timeoutSeconds));

            throw new AssistantUnavailable('The assistant ran out of time.');
        }

        Async\sleep(Duration::seconds($setting->timeoutSeconds - 1));

        return $this->written($this->reply($ask, $setting, $message), $writer, 0);
    }

    /** @return array{0: string, 1: ?string} */
    private function directive(string $message): array
    {
        if (!Str\starts_with($message, '!')) {
            return ['', null];
        }

        $words = Str\split($message, ' ', 2);

        return [$words[0], $words[1] ?? null];
    }

    private function toolCall(Ask $ask, ?string $name): Answer
    {
        $tool = null;

        foreach ($ask->tools as $offered) {
            if (null === $name || $offered->name === $name) {
                $tool = $offered;
                break;
            }
        }

        if (null === $tool) {
            throw new AssistantFailed(\sprintf(
                'No tool to call: the request offered %s.',
                [] === $ask->tools ? 'none' : \sprintf('%d, none named "%s"', \count($ask->tools), $name),
            ));
        }

        return Answer::call(new ToolCall(
            name: $tool->name,
            args: [],
            callId: 'scripted_call_1',
        ));
    }

    private function reply(Ask $ask, Setting $setting, string $message): string
    {
        return \sprintf(
            'Scripted reply in the %s context on %s, answering in %s. You said: %s',
            $ask->context->value,
            $setting->model,
            $ask->locale,
            '' === $message ? '(nothing)' : $message,
        );
    }
}
