<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\Availability;
use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\InteractionRecorder;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Ask;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\Resource\ResourceReader;
use App\AI\SystemPrompt;
use App\AI\Tool\ToolScope;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

final class AssistantController
{
    /** @var list<string> */
    private const FORBIDDEN = ['system', 'systemPrompt', 'system_prompt', 'instructions'];

    /** An area names what is on its screen: an event and, from sc-3984, its guests, tables, messages or budget. Twenty is several times that, and each resource here is a fixed set of fields (sc-78). */
    private const MAX_RESOURCES = 20;
    private const MAX_MESSAGES = 200;
    private const MAX_TOOLS = 64;

    public function __construct(
        private readonly AssistantInterface $assistant,
        private readonly Availability $availability,
        private readonly SystemPrompt $systemPrompt,
        private readonly InteractionRecorder $interactions,
        private readonly EntityManagerInterface $entityManager,
        private readonly LoggerInterface $logger,
        private readonly RateLimiterFactoryInterface $assistantChatLimiter,
        private readonly EventDirectoryInterface $eventDirectory,
        private readonly Security $security,
        private readonly ResourceReader $resourceReader,
    ) {
    }

    #[Route('/api/assistant/organisations/{organisationId}/chat', name: 'assistant_organisation_chat', methods: ['POST'])]
    #[InOrganisation(null)]
    public function chat(Request $request, string $organisationId): JsonResponse
    {
        return $this->answer($request, Uuid::fromString($organisationId), null);
    }

    #[Route('/api/assistant/events/{eventId}/chat', name: 'assistant_event_chat', methods: ['POST'])]
    #[InEvent(Permission::EventsRead)]
    public function chatAboutEvent(Request $request, string $eventId): JsonResponse
    {
        $event = Uuid::fromString($eventId);
        $organisation = $this->eventDirectory->organisationOf($event) ?? throw ApiException::notFound('access.not_found');

        return $this->answer($request, $organisation, $event);
    }

    private function answer(Request $request, Uuid $organisationId, ?Uuid $eventId): JsonResponse
    {
        $this->limit($request);

        if (!$this->assistant->isEnabled()) {
            $this->logger->info('Assistant turn refused: {reason}', [
                'reason' => $this->availability->unavailableReason() ?? 'unknown',
            ]);

            throw new ApiException(
                ErrorCode::AssistantUnavailable,
                'The assistant is not available.',
            );
        }

        $ask = $this->ask($request, $organisationId, $eventId);
        $prompt = $this->systemPrompt->build($ask);

        try {
            $answer = $this->assistant->chat($ask);
        } catch (AssistantSwitchedOff $e) {
            throw $this->recordAndRethrow(
                $ask,
                $prompt,
                InteractionRecorder::UNAVAILABLE,
                new ApiException(ErrorCode::AssistantUnavailable, 'The assistant is not available.', [], $e),
            );
        } catch (AssistantUnavailable $e) {
            throw $this->recordAndRethrow(
                $ask,
                $prompt,
                InteractionRecorder::UNAVAILABLE,
                new ApiException(ErrorCode::AssistantBusy, 'The assistant is busy. Please try again.', [], $e),
            );
        } catch (AssistantRefused $e) {
            throw $this->recordAndRethrow(
                $ask,
                $prompt,
                InteractionRecorder::REFUSED,
                new ApiException(ErrorCode::AssistantRefused, 'assistant.refused', [], $e),
            );
        } catch (AssistantFailed $e) {
            $this->logger->error('Assistant turn failed', ['exception' => $e]);

            throw $this->recordAndRethrow(
                $ask,
                $prompt,
                InteractionRecorder::FAILED,
                new ApiException(ErrorCode::InternalError, 'The assistant could not answer.', [], $e),
            );
        }

        $this->interactions->record($ask, $this->user(), $this->assistant, $prompt, InteractionRecorder::outcomeOf($answer), $answer);
        $this->entityManager->flush();

        return new JsonResponse([
            'success' => true,
            'data' => [
                'text' => $answer->text,
                'toolCall' => null === $answer->toolCall ? null : [
                    'name' => $answer->toolCall->name,
                    'args' => (object) $answer->toolCall->args,
                    'callId' => $answer->toolCall->callId,
                ],
                'usage' => [
                    'inputTokens' => $answer->inputTokens,
                    'outputTokens' => $answer->outputTokens,
                ],
                'resources' => $ask->resources,
            ],
        ]);
    }

    private function ask(Request $request, Uuid $organisationId, ?Uuid $eventId): Ask
    {
        $body = Input::body($request, Type\shape([
            'context' => Type\string(),
            'messages' => Type\vec(Type\shape([
                'role' => Type\string(),
                'content' => Type\optional(Type\nullable(Type\string())),
                'callId' => Type\optional(Type\nullable(Type\string())),
                'name' => Type\optional(Type\nullable(Type\string())),
                'args' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
                'result' => Type\optional(Type\mixed()),
            ], allowUnknownFields: true)),
            'tools' => Type\optional(Type\vec(Type\shape([
                'name' => Type\string(),
                'description' => Type\optional(Type\string()),
                'inputSchema' => Type\optional(Type\dict(Type\string(), Type\mixed())),
            ], allowUnknownFields: true))),
            'resources' => Type\optional(Type\vec(Type\string())),
            'resourceContext' => Type\optional(Type\mixed()),
            'sessionId' => Type\optional(Type\nullable(Type\string())),
        ], allowUnknownFields: true));

        foreach (self::FORBIDDEN as $key) {
            if (\array_key_exists($key, $body)) {
                throw new ApiException(ErrorCode::BadRequest, 'assistant.system_prompt_forbidden', parameters: ['{field}' => $key]);
            }
        }

        if (\array_key_exists('resourceContext', $body)) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.resource_context_removed');
        }

        $this->refuseOversized($body);

        $context = AssistantContext::tryFrom($body['context']);
        if (null === $context) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.context_unknown', parameters: [
                '{context}' => $body['context'],
                '{known}' => Str\join(Vec\map(AssistantContext::cases(), static fn (AssistantContext $c): string => $c->value), ', '),
            ]);
        }

        $read = $this->resourceReader->read(new ToolScope($this->user(), $organisationId, $eventId), $context, $body['resources'] ?? []);

        return new Ask(
            context: $context,
            conversation: \array_map($this->turn(...), $body['messages']),
            tools: \array_map(
                static fn (array $t): ToolDefinition => new ToolDefinition(
                    name: $t['name'],
                    description: $t['description'] ?? '',
                    inputSchema: $t['inputSchema'] ?? [],
                ),
                $body['tools'] ?? [],
            ),
            locale: $request->getLocale(),
            resourceContext: $read->section,
            sessionId: $body['sessionId'] ?? null,
            organisationId: $organisationId,
            eventId: $eventId,
            resources: $read->uris,
        );
    }

    /** @param array<string, mixed> $body */
    private function refuseOversized(array $body): void
    {
        $oversized = [];

        if (\count($body['messages']) > self::MAX_MESSAGES) {
            $oversized[] = [
                'propertyPath' => 'messages',
                'message' => 'assistant.too_many_turns',
                'code' => 'too_large',
                'parameters' => [
                    '{most}' => (string) self::MAX_MESSAGES,
                    '{count}' => (string) \count($body['messages']),
                ],
            ];
        }

        if (\count($body['tools'] ?? []) > self::MAX_TOOLS) {
            $oversized[] = [
                'propertyPath' => 'tools',
                'message' => 'assistant.too_many_tools',
                'code' => 'too_large',
                'parameters' => [
                    '{most}' => (string) self::MAX_TOOLS,
                    '{count}' => (string) \count($body['tools'] ?? []),
                ],
            ];
        }

        if (\count($body['resources'] ?? []) > self::MAX_RESOURCES) {
            $oversized[] = [
                'propertyPath' => 'resources',
                'message' => 'assistant.too_many_resources',
                'code' => 'too_large',
                'parameters' => [
                    '{most}' => (string) self::MAX_RESOURCES,
                    '{count}' => (string) \count($body['resources'] ?? []),
                ],
            ];
        }

        if ([] === $oversized) {
            return;
        }

        throw ApiException::validation($oversized, 'assistant.too_large');
    }

    /** @param array<string, mixed> $message */
    private function turn(array $message): Turn
    {
        /** @var string $role */
        $role = $message['role'];

        return match ($role) {
            'user' => Turn::user(Type\string()->coerce($message['content'] ?? '')),
            'assistant' => Turn::assistant(Type\string()->coerce($message['content'] ?? '')),
            'tool_call' => Turn::toolCall(
                Type\string()->coerce($message['callId'] ?? ''),
                Type\string()->coerce($message['name'] ?? ''),
                Type\dict(Type\string(), Type\mixed())->coerce($message['args'] ?? []),
            ),
            'tool_result' => Turn::toolResult(
                Type\string()->coerce($message['callId'] ?? ''),
                $message['result'] ?? null,
            ),
            default => throw new ApiException(ErrorCode::BadRequest, 'assistant.role_unknown', parameters: ['{role}' => $role]),
        };
    }

    /** @param array{cacheable: list<string>, perRequest: list<string>} $prompt */
    private function recordAndRethrow(Ask $ask, array $prompt, string $outcome, ApiException $e): ApiException
    {
        $this->interactions->record($ask, $this->user(), $this->assistant, $prompt, $outcome);
        $this->entityManager->flush();

        return $e;
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }

    private function limit(Request $request): void
    {
        $limiter = $this->assistantChatLimiter->create($request->getClientIp() ?? 'anonymous');

        $limit = $limiter->consume();
        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.assistant_requests', $limit->getRetryAfter());
        }
    }
}
