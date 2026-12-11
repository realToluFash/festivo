<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Ask;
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
use App\Enum\ToolAccess;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\SecureRandom;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** Asks one question as the product asks it, the fixture standing in for the database: the same prompt and sections, the same tools, guests named only by reference, and each tool answered from the fixture (sc-3986). */
final readonly class Evaluator
{
    private const int MOST_CALLS = 4;

    public function __construct(private ToolRegistry $toolRegistry)
    {
    }

    public function run(AssistantInterface $assistant, AssistantContext $context, Question $question, Fixture $fixture): QuestionRun
    {
        $names = $this->names($fixture);
        $conversation = [Turn::user($names->text($question->ask))];
        $calls = [];
        $in = 0;
        $out = 0;

        do {
            $answer = $assistant->chat(new Ask(
                context: $context,
                conversation: $conversation,
                tools: $this->tools($context),
                locale: $question->locale,
                resourceContext: [] === $fixture->resources ? null : ResourceReader::section($fixture->resources, $names),
                resources: Vec\keys($fixture->resources),
            ));
            $in += $answer->tokens->input;
            $out += $answer->tokens->output;
            $call = $answer->toolCall;

            if (null === $call) {
                return new QuestionRun($question, $answer->text ?? '', $calls, $in, $out)->judged($fixture);
            }

            $calls[] = ['name' => $call->name, 'args' => $call->args, 'proposes' => ToolAccess::Propose === $this->toolRegistry->named($call->name)?->declaration->access];
            $answerable = Iter\contains_key($fixture->toolResults, $call->name);

            if ($answerable) {
                $conversation[] = Turn::toolCall($call->callId, $call->name, $call->args);
                $conversation[] = Turn::toolResult($call->callId, $names->value($fixture->toolResults[$call->name]));
            }
        } while ($answerable && Iter\count($calls) < self::MOST_CALLS);

        return new QuestionRun($question, '', $calls, $in, $out)->judged($fixture);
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
