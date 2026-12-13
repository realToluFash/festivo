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
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

final readonly class ScriptedAssistant implements AssistantInterface
{
    private const array REMINDER = [
        'conditions' => [['type' => 'notReplied']],
        'subject' => 'A reminder',
        'message' => "{greeting}, we would love to know if you can come to {event} on {date}.\n\n{hosts}",
    ];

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

    /** `!busy-primary` fails the primary; `!slow-primary` runs it out of time, then the fallback answers a second short of its own (sc-3987); `!long` streams slowly enough to Stop (sc-3988). `!seat` proposes seats from what Seating's resources read, a party to the first table it fits (sc-3993). `!draft` proposes a message for the event it reads, with the JSON after it as the call's arguments, or a reminder to those who have not replied (sc-3994). */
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
            '!seat' === $directive => $this->seat($ask),
            '!draft' === $directive => $this->draft($ask, $argument),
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

    private function seat(Ask $ask): Answer
    {
        $read = [];

        foreach (Str\split($ask->resourceContext ?? '', "\n\n") as $chunk) {
            [$uri, $json] = Str\split($chunk, "\n", 2) + ['', ''];
            $read[Str\trim($uri)] = Str\starts_with($json, '{') ? Json\decode($json) : null;
        }

        $plan = null;
        $without = null;
        $eventId = '';

        foreach ($read as $uri => $data) {
            $onPlan = Regex\first_match($uri, '#^soirely://events/(?<event>[^/]+)/seating-plan$#', Regex\capture_groups(['event']));

            if (null !== $onPlan) {
                $plan = Type\shape(['tables' => Type\vec(Type\shape(['id' => Type\string(), 'freeChairs' => Type\int(), 'freeWheelchairSpaces' => Type\int(), 'nearExit' => Type\bool()], true))], true)->coerce($data);
                $eventId = $onPlan['event'];
            } elseif (Str\ends_with($uri, '/seating-plan/without-seat')) {
                $without = Type\shape(['guests' => Type\vec(Type\shape(['ref' => Type\string(), 'companions' => Type\vec(Type\string()), 'access' => Type\optional(Type\vec(Type\string()))], true))], true)->coerce($data);
            }
        }

        if (null === $plan || null === $without) {
            throw new AssistantFailed('No seating plan to seat: name Seating\'s two resources.');
        }

        $free = Vec\map($plan['tables'], static fn (array $table): array => [$table['freeChairs'], $table['freeWheelchairSpaces']]);
        $access = Dict\from_entries(Vec\map($without['guests'], static fn (array $guest): array => [$guest['ref'], $guest['access'] ?? []]));
        $companion = Dict\from_entries(Vec\flat_map($without['guests'], static fn (array $guest): array => Vec\map($guest['companions'], static fn (string $ref): array => [$ref, true])));
        $at = [];
        $notPlaced = [];

        foreach ($without['guests'] as $guest) {
            if (isset($companion[$guest['ref']])) {
                continue;
            }

            $party = [$guest['ref'], ...$guest['companions']];
            $exit = Iter\any($party, static fn (string $ref): bool => Iter\contains($access[$ref] ?? [], 'near_exit'));
            $wheelchair = Iter\count(Vec\filter($party, static fn (string $ref): bool => Iter\contains($access[$ref] ?? [], 'wheelchair_space')));
            $placed = false;

            foreach ($plan['tables'] as $i => $table) {
                if ($free[$i][0] >= Iter\count($party) && $free[$i][1] >= $wheelchair && (!$exit || $table['nearExit'])) {
                    $free[$i] = [$free[$i][0] - Iter\count($party), $free[$i][1] - $wheelchair];
                    $at[$table['id']] = [...$at[$table['id']] ?? [], ...$party];
                    $placed = true;
                    break;
                }
            }

            if (!$placed) {
                $notPlaced[] = ['guests' => $party, 'reason' => 'No table has enough free seats together, and parties are not split.'];
            }
        }

        return Answer::call(new ToolCall(
            name: 'propose_seats',
            args: [
                'eventId' => $eventId,
                'tables' => Vec\map_with_key($at, static fn (string $tableId, array $guests): array => ['tableId' => $tableId, 'why' => 'The first table with free seats for the whole party.', 'guests' => $guests]),
                'notPlaced' => $notPlaced,
            ],
            callId: 'scripted_call_1',
        ));
    }

    private function draft(Ask $ask, ?string $argument): Answer
    {
        $event = Regex\first_match($ask->resourceContext ?? '', '#^soirely://events/(?<event>[0-9a-f-]{36})$#m', Regex\capture_groups(['event']));

        if (null === $event) {
            throw new AssistantFailed('No event to draft for: name the event\'s resource.');
        }

        $args = null === $argument
            ? self::REMINDER
            : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($argument));

        return Answer::call(new ToolCall(name: 'propose_message', args: ['eventId' => $event['event'], ...$args], callId: 'scripted_call_1'));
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
