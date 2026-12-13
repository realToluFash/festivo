<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\ToolCall;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Json;
use Psl\Str;
use Psl\Type;

final readonly class ScriptedAssistant implements AssistantInterface
{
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

    /** `!busy-primary` fails the primary; `!slow-primary` runs it out of time, then the fallback answers a second short of its own (sc-3987). */
    public function chat(Ask $ask, Setting $setting): Answer
    {
        $message = Str\trim($ask->lastUserMessage() ?? '');
        [$directive, $argument] = $this->directive($message);
        $onPrimary = $setting->model === Setting::primary($ask->context)->model;

        return match (true) {
            '!refuse' === $directive => throw new AssistantRefused('assistant.refused'),
            '!busy' === $directive => throw new AssistantUnavailable('The assistant is busy. Please try again.', retryAfter: $argument),
            '!busy-primary' === $directive && $onPrimary => throw new AssistantUnavailable('The assistant is busy. Please try again.'),
            '!slow-primary' === $directive => $this->slow($ask, $setting, $onPrimary, $message),
            '!fail' === $directive => throw new AssistantFailed('A scripted failure.'),
            '!tool' === $directive => $this->toolCall($ask, $argument),
            default => Answer::text($this->reply($ask, $setting, $message)),
        };
    }

    private function slow(Ask $ask, Setting $setting, bool $onPrimary, string $message): Answer
    {
        if ($onPrimary) {
            Async\sleep(Duration::seconds($setting->timeoutSeconds));

            throw new AssistantUnavailable('The assistant ran out of time.');
        }

        Async\sleep(Duration::seconds($setting->timeoutSeconds - 1));

        return Answer::text($this->reply($ask, $setting, $message));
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

    /** `!tool name {"arg": …}` calls that tool with those arguments, so a scripted turn can propose (sc-108). */
    private function toolCall(Ask $ask, ?string $argument): Answer
    {
        [$name, $json] = null === $argument ? [null, null] : [...Str\split($argument, ' ', 2), null];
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
            args: [
                ...null !== $ask->eventId && isset($tool->inputSchema['properties']['eventId']) ? ['eventId' => $ask->eventId->toRfc4122()] : [],
                ...null === $json ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($json)),
            ],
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
