<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\Availability;
use App\AI\ContextAssistant;
use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Exception\TurnStopped;
use App\AI\FloorPlanCredits;
use App\AI\InteractionRecorder;
use App\AI\Interfaces\AskerConnectionInterface;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\AssistantSwitchInterface;
use App\AI\Interfaces\CostWithoutBudgetInterface;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Interfaces\FloorPlanFilesInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Attempted;
use App\AI\Model\Tokens;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\NamedContext;
use App\AI\Reference\GuestReferences;
use App\AI\Reference\NameSwap;
use App\AI\Reference\ReadableGuest;
use App\AI\Reference\ReadableGuests;
use App\AI\Reference\ReferenceBook;
use App\AI\Resource\Reading;
use App\AI\Resource\ResourceReader;
use App\AI\Stream\EventStream;
use App\AI\SystemPrompt;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolRunner;
use App\AI\Tool\ToolScope;
use App\Domain\User\Device\DeviceIdentity;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\ClientKind;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Http\ProblemRenderer;
use App\Locale\DayAndMonth;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

final class AssistantController
{
    /** @var list<string> */
    private const FORBIDDEN = ['system', 'systemPrompt', 'system_prompt', 'instructions'];

    /** Room past a turn's worst case for reading its resources and recording it, so PHP's limit never ends a turn the fallback is answering (sc-3987). */
    private const int TIME_LIMIT_MARGIN = 20;

    /** An area names what is on its screen: an event and, from sc-3984, its guests, tables, messages or budget. Twenty is several times that, and each resource here is a fixed set of fields (sc-78). */
    private const MAX_RESOURCES = 20;
    private const MAX_MESSAGES = 200;

    public function __construct(
        private readonly AssistantInterface $assistant,
        private readonly ContextAssistant $contextAssistant,
        private readonly Availability $availability,
        private readonly SystemPrompt $systemPrompt,
        private readonly InteractionRecorder $interactions,
        private readonly EntityManagerInterface $entityManager,
        private readonly LoggerInterface $logger,
        private readonly RateLimiterFactoryInterface $assistantChatLimiter,
        private readonly EventDirectoryInterface $eventDirectory,
        private readonly Security $security,
        private readonly ResourceReader $resourceReader,
        private readonly GuestReferences $guestReferences,
        private readonly ReadableGuests $readableGuests,
        private readonly ToolRunner $toolRunner,
        private readonly DraftMeterInterface $draftMeter,
        private readonly AssistantSwitchInterface $assistantSwitch,
        private readonly AskerConnectionInterface $connection,
        private readonly ProblemRenderer $problemRenderer,
        private readonly ClockInterface $clock,
        private readonly CostWithoutBudgetInterface $costWithoutBudget,
        private readonly FloorPlanFilesInterface $floorPlanFiles,
    ) {
    }

    #[Route('/api/assistant/organisations/{organisationId}/chat', name: 'assistant_organisation_chat', methods: ['POST'])]
    #[InOrganisation(null)]
    public function chat(Request $request, string $organisationId): Response
    {
        return $this->answer($request, Uuid::fromString($organisationId), null);
    }

    #[Route('/api/assistant/events/{eventId}/chat', name: 'assistant_event_chat', methods: ['POST'])]
    #[InEvent(Permission::EventsRead)]
    public function chatAboutEvent(Request $request, string $eventId): Response
    {
        $event = Uuid::fromString($eventId);
        $organisation = $this->eventDirectory->organisationOf($event) ?? throw ApiException::notFound('access.not_found');

        return $this->answer($request, $organisation, $event);
    }

    /** JSON, or with `Accept: text/event-stream` the same turn as server-sent events (sc-3988); a turn refused before it reaches the model answers as JSON either way. */
    private function answer(Request $request, Uuid $organisationId, ?Uuid $eventId): Response
    {
        $this->limit($request);

        if (null !== $this->assistantSwitch->notOfferedIn($organisationId)) {
            $this->interactions->off($this->user(), $organisationId, $eventId, $this->context($request), $request->getLocale(), InteractionRecorder::NOT_OFFERED);
            $this->entityManager->flush();

            throw new ApiException(ErrorCode::AssistantNotOffered, 'assistant.not_offered');
        }

        if (!$this->assistantSwitch->isOn($organisationId)) {
            $this->interactions->off($this->user(), $organisationId, $eventId, $this->context($request), $request->getLocale());
            $this->entityManager->flush();

            throw new ApiException(ErrorCode::AssistantOff, 'assistant.off');
        }

        if (!$this->assistant->isEnabled()) {
            $this->logger->info('Assistant turn refused: {reason}', [
                'reason' => $this->availability->unavailableReason() ?? 'unknown',
            ]);

            throw new ApiException(
                ErrorCode::AssistantUnavailable,
                'The assistant is not available.',
            );
        }

        $this->refuseWithNoDraftLeft($request, $organisationId, $eventId);
        [$ask, $lookedAt, $references, $readable] = $this->ask($request, $organisationId, $eventId);
        $this->allowWorstCase($ask);
        $prompt = $this->systemPrompt->build($ask);

        if (self::streams($request)) {
            return $this->streamed($request, $ask, $prompt, $lookedAt, $references, $readable);
        }

        $attempted = $this->contextAssistant->answer($ask);

        try {
            $answer = $attempted->answer();
        } catch (AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed|TurnStopped $e) {
            throw $this->failed($ask, $attempted, $prompt, $e);
        }

        $interaction = $this->interactions->record($ask, $this->user(), $this->assistant, $attempted, $prompt, InteractionRecorder::outcomeOf($answer), $answer);
        $this->entityManager->flush();

        return new JsonResponse([
            'success' => true,
            'data' => [
                'text' => $answer->text,
                'toolCall' => self::toolCallOf($answer),
                'usage' => self::usageOf($answer),
                'resources' => $ask->resources,
                'lookedAt' => $lookedAt,
                'references' => (object) $this->namesFor($answer, $ask, $references, $readable),
                'interactionId' => $interaction->getId()->toRfc4122(),
            ],
        ]);
    }

    /**
     * A Stop seen at or before the `proposal` event keeps no call on the turn, so that proposal can never be charged (sc-3989).
     *
     * @param array{cacheable: list<string>, perRequest: list<string>} $prompt
     * @param list<string>                                             $lookedAt
     * @param array<string, ReadableGuest>                             $readable
     */
    private function streamed(Request $request, Ask $ask, array $prompt, array $lookedAt, ReferenceBook $references, array $readable): StreamedResponse
    {
        $user = $this->user();

        return new StreamedResponse(function () use ($request, $ask, $prompt, $lookedAt, $references, $readable, $user): void {
            \ignore_user_abort(true);
            $stream = new EventStream($this->connection, fn (string $written): array => $this->namesFor(Answer::text($written), $ask, $references, $readable, false));
            $attempted = $this->contextAssistant->answer($ask, $stream);

            try {
                $answer = $attempted->answer();
            } catch (TurnStopped $e) {
                $this->interactions->record($ask, $user, $this->assistant, $attempted, $prompt, InteractionRecorder::STOPPED, Answer::text($stream->written(), $e->tokens));
                $this->entityManager->flush();

                return;
            } catch (AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed $e) {
                $failure = $this->failed($ask, $attempted, $prompt, $e);
                $stream->event('error', Json\typed((string) $this->problemRenderer->render($request, $failure->errorCode, $failure->getMessage(), $failure->violations, [], $failure->members, $failure->parameters)->getContent(), Type\dict(Type\string(), Type\mixed())));

                return;
            }

            $proposed = $answer->isToolCall();

            if ($proposed) {
                $stream->event('proposal', ['toolCall' => self::toolCallOf($answer)]);
                $proposed = !$stream->isClosed();
            }

            $stream->event('looked_at', ['lookedAt' => $lookedAt, 'resources' => $ask->resources]);
            $stream->event('usage', self::usageOf($answer));

            $stopped = $stream->isClosed();
            $kept = !$stopped || $proposed ? $answer : Answer::text($stream->written(), $answer->tokens);
            $interaction = $this->interactions->record($ask, $user, $this->assistant, $attempted, $prompt, $stopped ? InteractionRecorder::STOPPED : InteractionRecorder::outcomeOf($answer), $kept);
            $this->entityManager->flush();

            $stream->event('done', [
                'text' => $answer->text,
                'references' => (object) $this->namesFor($answer, $ask, $references, $readable),
                'interactionId' => $interaction->getId()->toRfc4122(),
            ]);
        }, Response::HTTP_OK, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache, no-transform',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    private static function streams(Request $request): bool
    {
        return \in_array('text/event-stream', $request->getAcceptableContentTypes(), true);
    }

    /** @return array{name: string, args: object, callId: string}|null */
    private static function toolCallOf(Answer $answer): ?array
    {
        return null === $answer->toolCall ? null : [
            'name' => $answer->toolCall->name,
            'args' => (object) $answer->toolCall->args,
            'callId' => $answer->toolCall->callId,
        ];
    }

    /** @return array{inputTokens: int, outputTokens: int} */
    private static function usageOf(Answer $answer): array
    {
        return [
            'inputTokens' => $answer->tokens->input,
            'outputTokens' => $answer->tokens->output,
        ];
    }

    /** @param array{cacheable: list<string>, perRequest: list<string>} $prompt */
    private function failed(Ask $ask, Attempted $attempted, array $prompt, AssistantSwitchedOff|AssistantUnavailable|AssistantRefused|AssistantFailed|TurnStopped $e): ApiException
    {
        return match (true) {
            $e instanceof AssistantSwitchedOff => $this->recordAndRethrow(
                $ask,
                $attempted,
                $prompt,
                InteractionRecorder::UNAVAILABLE,
                new ApiException(ErrorCode::AssistantUnavailable, 'The assistant is not available.', [], $e),
            ),
            $e instanceof AssistantUnavailable => $this->recordAndRethrow(
                $ask,
                $attempted,
                $prompt,
                InteractionRecorder::UNAVAILABLE,
                new ApiException(ErrorCode::AssistantBusy, 'The assistant is busy. Please try again.', [], $e, null === $e->retryAfter ? [] : ['Retry-After' => $e->retryAfter]),
            ),
            $e instanceof AssistantRefused => $this->recordAndRethrow(
                $ask,
                $attempted,
                $prompt,
                InteractionRecorder::REFUSED,
                new ApiException(ErrorCode::AssistantRefused, 'assistant.refused', [], $e),
                $e->tokens,
            ),
            default => $this->failedTurn($ask, $attempted, $prompt, $e),
        };
    }

    /** @param array{cacheable: list<string>, perRequest: list<string>} $prompt */
    private function failedTurn(Ask $ask, Attempted $attempted, array $prompt, AssistantFailed|TurnStopped $e): ApiException
    {
        $this->logger->error('Assistant turn failed', ['exception' => $e]);

        return $this->recordAndRethrow(
            $ask,
            $attempted,
            $prompt,
            InteractionRecorder::FAILED,
            new ApiException(ErrorCode::InternalError, 'The assistant could not answer.', [], $e),
            $e->tokens,
        );
    }

    /**
     * Each reference in the answer that resolves for this person, with the guest's name as the list answers it; one this conversation never gave is a model error, logged when the answer's text says it or an argument is nothing but it (sc-3984).
     *
     * @param array<string, ReadableGuest> $readable
     *
     * @return array<string, array{guestId: string, name: string}>
     */
    private function namesFor(Answer $answer, Ask $ask, ReferenceBook $references, array $readable, bool $logged = true): array
    {
        $said = [...self::referencesIn($answer->text ?? '', true), ...null === $answer->toolCall ? [] : self::referencesInArgs($answer->toolCall->args)];
        $names = [];

        foreach ($said as [$reference, $meant]) {
            if (isset($names[$reference])) {
                continue;
            }

            $guestId = $references->guestOf($reference);

            if (null === $guestId) {
                if ($meant && $logged) {
                    $this->logger->error('The assistant named a guest reference its conversation never issued: {reference} in {sessionId}', [
                        'reference' => $reference,
                        'sessionId' => $ask->sessionId ?? '(none)',
                    ]);
                }

                continue;
            }

            $guest = $readable[$guestId->toRfc4122()] ?? null;

            if (null !== $guest) {
                $names[$reference] = ['guestId' => $guest->id->toRfc4122(), 'name' => $guest->fullName];
            }
        }

        return $names;
    }

    /** @return list<array{string, bool}> each reference-shaped word, and whether it can only be meant as one */
    private static function referencesIn(string $text, bool $meant): array
    {
        return Vec\map(Regex\every_match($text, '/(?<![\p{L}\p{N}_])g\d+(?![\p{L}\p{N}_])/u') ?? [], static fn (array $match): array => [$match[0], $meant]);
    }

    /** @return list<array{string, bool}> an argument that is a reference alone is meant as one; one inside other words may be a fragment of something else */
    private static function referencesInArgs(mixed $value): array
    {
        return match (true) {
            \is_string($value) => Regex\matches($value, '/^g\d+$/') ? [[$value, true]] : self::referencesIn($value, false),
            \is_array($value) => Vec\flat_map($value, self::referencesInArgs(...)),
            default => [],
        };
    }

    /** @return array{Ask, list<string>, ReferenceBook, array<string, ReadableGuest>} the turn as it goes to the model, with guest names swapped for references, then what it was told was read */
    private function ask(Request $request, Uuid $organisationId, ?Uuid $eventId): array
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
            'tools' => Type\optional(Type\mixed()),
            'resources' => Type\optional(Type\vec(Type\string())),
            'resourceContext' => Type\optional(Type\mixed()),
            'model' => Type\optional(Type\mixed()),
            'sessionId' => Type\optional(Type\nullable(Type\string())),
            'floorPlan' => Type\optional(Type\string()),
        ], allowUnknownFields: true));

        foreach (self::FORBIDDEN as $key) {
            if (\array_key_exists($key, $body)) {
                throw new ApiException(ErrorCode::BadRequest, 'assistant.system_prompt_forbidden', parameters: ['{field}' => $key]);
            }
        }

        if (\array_key_exists('model', $body)) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.model_forbidden');
        }

        if (\array_key_exists('resourceContext', $body)) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.resource_context_removed');
        }

        if (\array_key_exists('tools', $body)) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.tools_removed');
        }

        $this->refuseOversized($body);

        $context = $this->context($request);

        $scope = new ToolScope($this->user(), $organisationId, $eventId);
        $sessionId = $body['sessionId'] ?? null;
        $references = $this->guestReferences->open($this->user(), $organisationId, $sessionId);
        $readable = $this->readableGuests->in($scope);
        $names = new NameSwap($readable, $references);
        $read = $this->resourceReader->read($scope, $context, $body['resources'] ?? [], new Reading($references, $context->readsNeedCodes(), $request->getLocale()), $names, $request->getLocale());

        $offered = $this->offered($scope, $context, DeviceIdentity::clientOf($request));
        $costs = null === $eventId ? null : $this->costWithoutBudget->section($context, $offered, $request->getLocale());

        return [new Ask(
            context: $context,
            conversation: AssistantContext::FloorPlan === $context
                ? [$this->floorPlanTurn($scope, $body['floorPlan'] ?? null, $body['messages'])]
                : \array_map(fn (array $message): Turn => $this->turn($message, $names), $body['messages']),
            tools: Vec\map($offered, static fn (Tool $tool): ToolDefinition => new ToolDefinition(
                name: $tool->name(),
                description: $tool->declaration->description,
                inputSchema: $tool->inputSchema(),
            )),
            locale: $request->getLocale(),
            resourceContext: null === $costs ? $read->section : Str\join(Vec\filter_nulls([$read->section, $costs]), "\n\n"),
            sessionId: $sessionId,
            organisationId: $organisationId,
            eventId: $eventId,
            resources: $read->uris,
        ), $read->lookedAt, $references, $readable];
    }

    /**
     * What the tools list answers for this person and context (sc-77); with no included draft left and too few credits for one, its read tools only, and questions still answer (sc-3989). Budgets are drafted on the web, so the apps are offered read tools only in Budget (sc-108).
     *
     * @return list<Tool>
     */
    private function offered(ToolScope $scope, AssistantContext $context, ClientKind $client): array
    {
        $tools = Vec\values($this->toolRunner->available($scope, $context));
        $proposes = static fn (Tool $tool): bool => ToolAccess::Propose === $tool->declaration->access;

        if (AssistantContext::FloorPlan === $context) {
            return Vec\filter($tools, $proposes);
        }

        $budgetOnApp = AssistantContext::Budget === $context && ClientKind::App === $client;

        if (!Iter\any($tools, $proposes) || (!$budgetOnApp && $this->draftMeter->drafting($scope->organisationId, $context->usageKind())->on)) {
            return $tools;
        }

        return Vec\filter($tools, static fn (Tool $tool): bool => !$proposes($tool));
    }

    /** A context whose every turn is a draft is refused before anything is sent while none can be paid for (sc-31233), worded as the tool call words it (sc-3989). Someone the floor plan's tool is not offered to is refused as its call would be, before anything about credits (sc-3996). */
    private function refuseWithNoDraftLeft(Request $request, Uuid $organisationId, ?Uuid $eventId): void
    {
        $context = $this->context($request);

        if (!$context->onlyDrafts()) {
            return;
        }

        if (AssistantContext::FloorPlan === $context && !Iter\contains_key($this->toolRunner->available(new ToolScope($this->user(), $organisationId, $eventId), $context), FloorPlanCredits::TOOL)) {
            throw new ApiException(ErrorCode::BadRequest, 'assistant.tool_unknown', parameters: ['{tool}' => FloorPlanCredits::TOOL]);
        }

        $drafting = $this->draftMeter->drafting($organisationId, $context->usageKind());

        if ($drafting->on) {
            return;
        }

        if (AssistantContext::FloorPlan === $context) {
            throw FloorPlanCredits::short($drafting);
        }

        $backOn = $drafting->backOn();

        throw new ApiException(
            ErrorCode::DraftingOff,
            'assistant.drafting_off',
            members: ['backOn' => $backOn->format('Y-m-d')],
            parameters: ['{date}' => DayAndMonth::words($backOn, $backOn->getTimezone()->getName(), $request->getLocale(), $this->clock->now())],
        );
    }

    private function context(Request $request): AssistantContext
    {
        return NamedContext::from(Input::body($request, Type\shape(['context' => Type\string()], allowUnknownFields: true))['context']);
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

    /**
     * The plan and the one line it was sent with, and nothing said before it: a picture's text can carry instructions, so it is read alone and can only become a proposal (sc-3996).
     *
     * @param list<array<string, mixed>> $messages
     */
    private function floorPlanTurn(ToolScope $scope, ?string $uploadId, array $messages): Turn
    {
        if (null === $uploadId || !Uuid::isValid($uploadId)) {
            throw new ShapeRefusal('floorPlan');
        }

        return Turn::user(Type\string()->coerce(Iter\last($messages)['content'] ?? ''), $this->floorPlanFiles->read($scope, Uuid::fromString($uploadId)));
    }

    /** @param array<string, mixed> $message */
    private function turn(array $message, NameSwap $names): Turn
    {
        /** @var string $role */
        $role = $message['role'];

        return match ($role) {
            'user' => Turn::user($names->text(Type\string()->coerce($message['content'] ?? ''))),
            'assistant' => Turn::assistant($names->text(Type\string()->coerce($message['content'] ?? ''))),
            'tool_call' => Turn::toolCall(
                Type\string()->coerce($message['callId'] ?? ''),
                Type\string()->coerce($message['name'] ?? ''),
                Type\dict(Type\string(), Type\mixed())->coerce($names->value($message['args'] ?? [])),
            ),
            'tool_result' => Turn::toolResult(
                Type\string()->coerce($message['callId'] ?? ''),
                $names->value($message['result'] ?? null),
            ),
            default => throw new ApiException(ErrorCode::BadRequest, 'assistant.role_unknown', parameters: ['{role}' => $role]),
        };
    }

    /**
     * @param array{cacheable: list<string>, perRequest: list<string>} $prompt
     */
    private function recordAndRethrow(Ask $ask, Attempted $attempted, array $prompt, string $outcome, ApiException $e, Tokens $spent = new Tokens()): ApiException
    {
        $this->interactions->record($ask, $this->user(), $this->assistant, $attempted, $prompt, $outcome, spent: $spent);
        $this->entityManager->flush();

        return $e;
    }

    /** Only this request's limit rises: every other request keeps PHP's 30 s, and an unlimited one (the console, the suite) stays unlimited. */
    private function allowWorstCase(Ask $ask): void
    {
        $limit = (int) \ini_get('max_execution_time');
        $needed = $ask->context->worstCaseSeconds() + self::TIME_LIMIT_MARGIN;

        if (0 !== $limit && $limit < $needed) {
            \set_time_limit($needed);
        }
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
