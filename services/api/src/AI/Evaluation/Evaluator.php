<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\FloorPlanFilesInterface;
use App\AI\Interfaces\FloorPlanReadingInterface;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\ToolCall;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\Reference\NameSwap;
use App\AI\Reference\ReadableGuest;
use App\AI\Reference\ReferenceBook;
use App\AI\Resource\ResourceReader;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolRegistry;
use App\Entity\AssistantGuestReference;
use App\Enum\AssistantContext;
use App\Enum\NeedKind;
use App\Enum\ToolAccess;
use App\Locale\NeedWords;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Asks one question as the product asks it, the fixture standing in for the database: the same prompt and sections, the same tools, guests named only by reference, need codes worded in the question's language as guests in numbers words them (sc-161862), and each tool answered from the fixture (sc-3986). */
final readonly class Evaluator
{
    private const int MOST_CALLS = 4;

    public function __construct(
        private ToolRegistry $toolRegistry,
        private ClockInterface $clock,
        private NeedWords $needWords,
        private FloorPlanReadingInterface $floorPlanReading,
    ) {
    }

    public function run(AssistantInterface $assistant, Setting $setting, AssistantContext $context, Question $question, Fixture $fixture): QuestionRun
    {
        $fixture = $this->worded($fixture, $question->locale);
        $names = $this->names($fixture);
        $conversation = [Turn::user($names->text($question->ask), null === $question->floorPlan ? null : $this->floorPlanReading->attachment($question->floorPlan->bytes()))];
        $calls = [];
        $responses = [];
        $sent = $this->clock->now();

        do {
            try {
                $answer = $assistant->chat(new Ask(
                    context: $context,
                    conversation: $conversation,
                    tools: $this->tools($context),
                    locale: $question->locale,
                    resourceContext: [] === $fixture->resources ? null : ResourceReader::section($fixture->resources, $names) . ($context->saysWhatItCannotSee() ? "\n\n" . ResourceReader::notShown($fixture->withheld) : ''),
                    resources: Vec\keys($fixture->resources),
                ), $setting);
            } catch (AssistantRefused $e) {
                return new QuestionRun($question, '', $calls, [...$responses, $e->tokens], Outcome::Refused);
            } catch (AssistantFailed $e) {
                return new QuestionRun($question, '', $calls, [...$responses, $e->tokens], Outcome::Failed, failure: $e->getMessage());
            } catch (AssistantUnavailable|AssistantSwitchedOff $e) {
                return new QuestionRun($question, '', $calls, $responses, Outcome::Failed, failure: $e->getMessage());
            }

            $responses[] = $answer->tokens;
            $call = $answer->toolCall;

            if (null === $call) {
                return new QuestionRun($question, $answer->text ?? '', $calls, $responses, seconds: $this->secondsSince($sent))->judged($fixture);
            }

            $calls[] = ['name' => $call->name, 'args' => $call->args, 'proposes' => ToolAccess::Propose === $this->toolRegistry->named($call->name)?->declaration->access];
            $answerable = Iter\contains_key($fixture->toolResults, $call->name);

            if ($answerable) {
                $conversation[] = Turn::toolCall($call->callId, $call->name, $call->args);
                $conversation[] = Turn::toolResult($call->callId, $names->value($fixture->toolResults[$call->name]));
            }
        } while ($answerable && Iter\count($calls) < self::MOST_CALLS);

        return new QuestionRun($question, '', $calls, $responses, seconds: $this->secondsSince($sent), room: $this->room($question, $call))->judged($fixture);
    }

    private function room(Question $question, ToolCall $call): ?RoomRead
    {
        return null === $question->floorPlan || FloorPlanFilesInterface::TOOL !== $call->name
            ? null
            : $this->floorPlanReading->laid($call->args, $question->floorPlan->widthCm, $question->floorPlan->lengthCm);
    }

    private function worded(Fixture $fixture, string $locale): Fixture
    {
        $resources = Dict\map_with_key($fixture->resources, function (string $uri, mixed $read) use ($locale): mixed {
            $counted = Type\shape(['counts' => Type\dict(Type\string(), Type\mixed())], true);

            if (!Str\ends_with($uri, '/guests/counts') || !$counted->matches($read)) {
                return $read;
            }

            $counts = $counted->coerce($read)['counts'];

            if (!Iter\any(NeedKind::cases(), static fn (NeedKind $kind): bool => isset($counts[$kind->field()]))) {
                return $read;
            }

            return [...$counted->coerce($read), 'counts' => [...$counts, 'needWords' => $this->needWords->forCounts($counts, $locale)]];
        });

        return new Fixture($resources, $fixture->toolResults, $fixture->guests, $fixture->links, $fixture->withheld);
    }

    /** From the ask sent to the last response, tool rounds included. */
    private function secondsSince(DateTimeImmutable $sent): float
    {
        $taken = $sent->diff($this->clock->now());

        return (float) ((($taken->days ?: 0) * 24 + $taken->h) * 3600 + $taken->i * 60 + $taken->s) + $taken->f;
    }

    /** @return list<ToolDefinition> the context's tools, as the tools route lists them to an owner */
    private function tools(AssistantContext $context): array
    {
        return Vec\map(Dict\filter($this->toolRegistry->all(), static fn (Tool $tool): bool => $tool->isIn($context)), static fn (Tool $tool): ToolDefinition => new ToolDefinition($tool->name(), $tool->declaration->description, $tool->inputSchema()));
    }

    private function names(Fixture $fixture): NameSwap
    {
        $event = Uuid::fromString($fixture->eventId());
        $nobody = Uuid::fromString('00000000-0000-7000-8000-000000000000');
        $issued = Vec\map($fixture->guests, static fn (FixtureGuest $guest): AssistantGuestReference => new AssistantGuestReference($nobody, 'evaluation', $guest->ref, $guest->id, $event, $nobody, new DateTimeImmutable()));

        return new NameSwap(
            Dict\from_entries(Vec\map($fixture->guests, static fn (FixtureGuest $guest): array => [$guest->id->toRfc4122(), new ReadableGuest($guest->id, $event, $guest->fullName, $guest->greetAs)])),
            new ReferenceBook($issued, static fn (string $drawn): string => $drawn, SecureRandom\int(...)),
        );
    }
}
