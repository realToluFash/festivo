<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\Exception\ToolWrote;
use App\AI\Tool\CallTracer;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolCallRecorder;
use App\AI\Tool\ToolRunner;
use App\AI\Tool\ToolScope;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ToolCallOutcome;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** The assistant's tools run here, beside its chat and under the same access; the chat itself runs none (sc-79). */
final readonly class AssistantToolController
{
    public function __construct(
        private ToolRunner $toolRunner,
        private CallTracer $callTracer,
        private ToolCallRecorder $toolCallRecorder,
        private EventDirectoryInterface $eventDirectory,
        private Security $security,
        private LoggerInterface $logger,
        private RateLimiterFactoryInterface $assistantToolCallLimiter,
    ) {
    }

    #[Route('/api/assistant/organisations/{organisationId}/tools', name: 'assistant_organisation_tools', methods: ['GET'])]
    #[InOrganisation(null)]
    public function organisationTools(string $organisationId): JsonResponse
    {
        return $this->list(new ToolScope($this->user(), Uuid::fromString($organisationId), null));
    }

    #[Route('/api/assistant/organisations/{organisationId}/tools/call', name: 'assistant_organisation_tool_call', methods: ['POST'])]
    #[InOrganisation(null)]
    public function callInOrganisation(Request $request, string $organisationId): JsonResponse
    {
        return $this->call($request, new ToolScope($this->user(), Uuid::fromString($organisationId), null));
    }

    #[Route('/api/assistant/events/{eventId}/tools', name: 'assistant_event_tools', methods: ['GET'])]
    #[InEvent(Permission::EventsRead)]
    public function eventTools(string $eventId): JsonResponse
    {
        return $this->list($this->eventScope($eventId));
    }

    #[Route('/api/assistant/events/{eventId}/tools/call', name: 'assistant_event_tool_call', methods: ['POST'])]
    #[InEvent(Permission::EventsRead)]
    public function callInEvent(Request $request, string $eventId): JsonResponse
    {
        return $this->call($request, $this->eventScope($eventId));
    }

    private function list(ToolScope $scope): JsonResponse
    {
        return new JsonResponse([
            'success' => true,
            'data' => [
                'tools' => Vec\map($this->toolRunner->available($scope), static fn (Tool $tool): array => [
                    'name' => $tool->name(),
                    'description' => $tool->declaration->description,
                    'inputSchema' => $tool->inputSchema(),
                ]),
            ],
        ]);
    }

    private function call(Request $request, ToolScope $scope): JsonResponse
    {
        $this->limit($scope->user);

        $body = Input::body($request, Type\shape([
            'sessionId' => Type\string(),
            'callId' => Type\string(),
            'name' => Type\string(),
            'args' => Type\optional(Type\dict(Type\string(), Type\mixed())),
        ]));
        $args = $body['args'] ?? [];

        if (!$this->callTracer->wasIssued($scope, $body['sessionId'], $body['callId'])) {
            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Refused);

            throw new ApiException(ErrorCode::BadRequest, 'assistant.call_unknown', parameters: ['{callId}' => $body['callId']]);
        }

        try {
            $result = $this->toolRunner->run($scope, $body['name'], $args, $request->getLocale());
        } catch (Throwable $e) {
            $outcome = match (true) {
                $e instanceof ApiException && ErrorCode::NotFound === $e->errorCode => ToolCallOutcome::NotFound,
                $e instanceof ApiException && ErrorCode::BadRequest === $e->errorCode => ToolCallOutcome::Refused,
                default => ToolCallOutcome::Failed,
            };
            if (ToolCallOutcome::Failed === $outcome) {
                $this->logger->error('Assistant tool {tool} failed', ['tool' => $body['name'], 'exception' => $e, 'toolWrote' => $e instanceof ToolWrote]);
            }

            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, $outcome);

            if (ToolCallOutcome::Failed !== $outcome) {
                throw $e;
            }

            throw new ApiException(ErrorCode::InternalError, 'The tool could not run.', [], $e);
        }

        $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Answered);

        return new JsonResponse([
            'success' => true,
            'data' => [
                'callId' => $body['callId'],
                'name' => $body['name'],
                'result' => $result,
            ],
        ]);
    }

    private function eventScope(string $eventId): ToolScope
    {
        $event = Uuid::fromString($eventId);

        return new ToolScope(
            $this->user(),
            $this->eventDirectory->organisationOf($event) ?? throw ApiException::notFound('access.not_found'),
            $event,
        );
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }

    /** Per person, now that there are accounts; the chat's own limit is per IP and unchanged. */
    private function limit(User $user): void
    {
        $limit = $this->assistantToolCallLimiter->create($user->getId()->toRfc4122())->consume();

        if (!$limit->isAccepted()) {
            throw ApiException::tooManyAttempts('limits.assistant_requests', $limit->getRetryAfter());
        }
    }
}
