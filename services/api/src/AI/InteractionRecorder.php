<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Attempted;
use App\AI\Model\Tokens;
use App\AI\Model\ToolDefinition;
use App\Entity\AssistantInteraction;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AssistantContext;
use App\Enum\ProposalOutcome;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

final readonly class InteractionRecorder
{
    public const ANSWERED = 'answered';
    public const TOOL_CALL = 'tool_call';
    public const REFUSED = 'refused';
    public const UNAVAILABLE = 'unavailable';
    public const FAILED = 'failed';
    public const OFF = 'off';
    public const STOPPED = 'stopped';
    public const NOT_OFFERED = 'not_offered';

    private const RESPONSE_LIMIT = 2000;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param array{cacheable: list<string>, perRequest: list<string>} $prompt as sent
     * @param Tokens                                                   $spent  what a turn that ended without an answer cost
     */
    public function record(
        Ask $ask,
        User $askedBy,
        AssistantInterface $assistant,
        Attempted $attempted,
        array $prompt,
        string $outcome,
        ?Answer $answer = null,
        Tokens $spent = new Tokens(),
    ): AssistantInteraction {
        $tokens = $answer?->tokens ?? $spent;
        $interaction = new AssistantInteraction(
            actorType: Actor::User,
            actorId: $askedBy->getId(),
            actorLabel: null,
            sessionId: $ask->sessionId,
            organisationId: $ask->organisationId,
            eventId: $ask->eventId,
            context: $ask->context->value,
            usageFeature: $ask->context->usageFeature(),
            provider: $assistant->provider(),
            model: $attempted->setting->model,
            locale: $ask->locale,
            outcome: $outcome,
            systemPrompt: Str\join([...$prompt['cacheable'], ...$prompt['perRequest']], "\n\n"),
            userPrompt: $ask->lastUserMessage(),
            resourceContext: $ask->resourceContext,
            toolsOffered: Vec\map($ask->tools, static fn (ToolDefinition $t): string => $t->name),
            toolCalled: $answer?->toolCall?->name,
            toolCallId: $answer?->toolCall?->callId,
            response: null === $answer?->text ? null : Str\slice($answer->text, 0, self::RESPONSE_LIMIT),
            inputTokens: $tokens->input,
            outputTokens: $tokens->output,
            cacheCreationInputTokens: $tokens->cacheCreationInput,
            cacheReadInputTokens: $tokens->cacheReadInput,
            resources: $ask->resources,
            promptVersion: $ask->context->promptVersion(),
            fellBack: $attempted->fellBack,
        );

        $this->entityManager->persist($interaction);

        return $interaction;
    }

    /** A turn refused because its organisation turned the assistant off (sc-3991), or, as `NOT_OFFERED`, because its country is not served (sc-159250): nothing was sent, so it keeps no question, no prompt and no model, and spent nothing. */
    public function off(User $askedBy, Uuid $organisationId, ?Uuid $eventId, AssistantContext $context, string $locale, string $outcome = self::OFF): AssistantInteraction
    {
        $interaction = new AssistantInteraction(
            actorType: Actor::User,
            actorId: $askedBy->getId(),
            actorLabel: null,
            sessionId: null,
            organisationId: $organisationId,
            eventId: $eventId,
            context: $context->value,
            usageFeature: $context->usageFeature(),
            provider: null,
            model: null,
            locale: $locale,
            outcome: $outcome,
            systemPrompt: null,
            userPrompt: null,
            resourceContext: null,
            toolsOffered: [],
        );

        $this->entityManager->persist($interaction);

        return $interaction;
    }

    /** The turn whose answer asked for the propose call delivered its proposal, charged on that usage record (sc-3989). */
    public function delivered(Uuid $interactionId, Uuid $usageRecordId): void
    {
        $interaction = $this->entityManager->find(AssistantInteraction::class, $interactionId) ?? throw new LogicException('No interaction ' . $interactionId->toRfc4122() . '.');
        $interaction->delivered($usageRecordId);
        $this->entityManager->flush();
    }

    /** False for a turn that delivered no proposal to this person, which reads as one that does not exist (sc-3989). */
    public function resolve(User $resolvedBy, Uuid $interactionId, ProposalOutcome $outcome): bool
    {
        $interaction = $this->entityManager->find(AssistantInteraction::class, $interactionId);

        if (null === $interaction || !$interaction->hasDeliveredProposal() || Actor::User !== $interaction->getActorType() || !$resolvedBy->getId()->equals($interaction->getActorId())) {
            return false;
        }

        $interaction->resolve($outcome, $this->clock->now());
        $this->entityManager->flush();

        return true;
    }

    public static function outcomeOf(Answer $answer): string
    {
        return $answer->isToolCall() ? self::TOOL_CALL : self::ANSWERED;
    }
}
