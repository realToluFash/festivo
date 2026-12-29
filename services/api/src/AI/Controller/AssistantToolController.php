<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\Exception\DraftingOff;
use App\AI\Exception\ToolWrote;
use App\AI\FloorPlanCredits;
use App\AI\InteractionRecorder;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Model\DraftCharge;
use App\AI\NamedContext;
use App\AI\Reference\GuestReferences;
use App\AI\Tool\CallTracer;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolCallRecorder;
use App\AI\Tool\ToolRunner;
use App\AI\Tool\ToolScope;
use App\Domain\User\Device\DeviceIdentity;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\ClientKind;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use App\Enum\ToolCallOutcome;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Locale\DayAndMonth;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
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
        private DraftMeterInterface $draftMeter,
        private InteractionRecorder $interactionRecorder,
        private ClockInterface $clock,
        private GuestReferences $guestReferences,
    ) {
    }

    #[Route('/api/assistant/organisations/{organisationId}/tools', name: 'assistant_organisation_tools', methods: ['GET'])]
    #[InOrganisation(null)]
    public function organisationTools(Request $request, string $organisationId): JsonResponse
    {
        return $this->list($request, new ToolScope($this->user(), Uuid::fromString($organisationId), null));
    }

    #[Route('/api/assistant/organisations/{organisationId}/tools/call', name: 'assistant_organisation_tool_call', methods: ['POST'])]
    #[InOrganisation(null)]
    public function callInOrganisation(Request $request, string $organisationId): JsonResponse
    {
        return $this->call($request, new ToolScope($this->user(), Uuid::fromString($organisationId), null));
    }

    #[Route('/api/assistant/events/{eventId}/tools', name: 'assistant_event_tools', methods: ['GET'])]
    #[InEvent(Permission::EventsRead)]
    public function eventTools(Request $request, string $eventId): JsonResponse
    {
        return $this->list($request, $this->eventScope($eventId));
    }

    #[Route('/api/assistant/events/{eventId}/tools/call', name: 'assistant_event_tool_call', methods: ['POST'])]
    #[InEvent(Permission::EventsRead)]
    public function callInEvent(Request $request, string $eventId): JsonResponse
    {
        return $this->call($request, $this->eventScope($eventId));
    }

    private function list(Request $request, ToolScope $scope): JsonResponse
    {
        $context = NamedContext::from(Input::query($request, Type\shape(['context' => Type\string()], allowUnknownFields: true))['context']);

        return new JsonResponse([
            'success' => true,
            'data' => [
                'tools' => Vec\map($this->toolRunner->available($scope, $context), static fn (Tool $tool): array => [
                    'name' => $tool->name(),
                    'description' => $tool->declaration->description,
                    'inputSchema' => $tool->inputSchema(),
                ]),

                'drafting' => $this->draftMeter->drafting($scope->organisationId, $context->usageKind())->written(),
            ],
        ]);
    }

    /** Judged against the context of the turn that issued the call; a `context` in the body is ignored, since a tampered request could name any (sc-77). */
    private function call(Request $request, ToolScope $scope): JsonResponse
    {
        $this->limit($scope->user);

        $body = Input::body($request, Type\shape([
            'sessionId' => Type\string(),
            'callId' => Type\string(),
            'name' => Type\string(),
            'args' => Type\optional(Type\dict(Type\string(), Type\mixed())),
            'context' => Type\optional(Type\mixed()),
        ]));
        $args = $body['args'] ?? [];
        $issuedIn = $this->callTracer->contextOf($scope, $body['sessionId'], $body['callId']);

        if (null === $issuedIn) {
            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Refused);

            throw new ApiException(ErrorCode::BadRequest, 'assistant.call_unknown', parameters: ['{callId}' => $body['callId']]);
        }

        $context = AssistantContext::tryFrom($issuedIn);

        if (null === $context) {
            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Refused);

            throw new ApiException(ErrorCode::BadRequest, 'assistant.tool_unknown', parameters: ['{tool}' => $body['name']]);
        }

        $this->refuseDraftFromApp($request, $scope, $context, $body, $args);
        $hold = $this->holdDraft($scope, $context, $body, $args, $request->getLocale());

        try {
            $reads = $this->toolRunner->available($scope, $context)[$body['name']] ?? null;
            $references = true === $reads?->readsReferences() ? $this->guestReferences->open($scope->user, $scope->organisationId, $body['sessionId']) : null;
            $result = $this->toolRunner->run($scope, $context, $body['name'], $args, $request->getLocale(), $references);
        } catch (Throwable $e) {
            $outcome = match (true) {
                $e instanceof ApiException && ErrorCode::NotFound === $e->errorCode => ToolCallOutcome::NotFound,
                $e instanceof ApiException && Iter\contains([ErrorCode::BadRequest, ErrorCode::ValidationFailed], $e->errorCode) => ToolCallOutcome::Refused,
                default => ToolCallOutcome::Failed,
            };
            if (ToolCallOutcome::Failed === $outcome) {
                $this->logger->error('Assistant tool {tool} failed', ['tool' => $body['name'], 'exception' => $e, 'toolWrote' => $e instanceof ToolWrote]);
            }

            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, $outcome);
            $this->settleDraft($hold, $scope, $context, $body, null);

            if (ToolCallOutcome::Failed !== $outcome) {
                throw $e;
            }

            throw new ApiException(ErrorCode::InternalError, 'The tool could not run.', [], $e);
        }

        $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Answered);
        $charge = $this->settleDraft($hold, $scope, $context, $body, $result);

        return new JsonResponse([
            'success' => true,
            'data' => [
                'callId' => $body['callId'],
                'name' => $body['name'],
                'result' => $result,
                ...AssistantContext::FloorPlan === $context ? ['charged' => $this->charged($scope, $context, $charge)] : [],
            ],
        ]);
    }

    /**
     * Budgets are drafted on the web (sc-108, after sc-93): a propose call from the app in Budget is refused before anything is held or charged.
     *
     * @param array{sessionId: string, callId: string, name: string, ...} $body
     * @param array<string, mixed>                                        $args
     */
    private function refuseDraftFromApp(Request $request, ToolScope $scope, AssistantContext $context, array $body, array $args): void
    {
        if (AssistantContext::Budget !== $context || ClientKind::App !== DeviceIdentity::clientOf($request)) {
            return;
        }

        $tool = $this->toolRunner->available($scope, $context)[$body['name']] ?? null;

        if (null === $tool || ToolAccess::Propose !== $tool->declaration->access) {
            return;
        }

        $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Refused);

        throw new ApiException(ErrorCode::BadRequest, 'assistant.drafted_on_web');
    }

    /**
     * A propose call is held before it runs; with no draft left it is refused, and the tool never runs (sc-3989).
     *
     * @param array{sessionId: string, callId: string, name: string, ...} $body
     * @param array<string, mixed>                                        $args
     */
    private function holdDraft(ToolScope $scope, AssistantContext $context, array $body, array $args, string $locale): ?Uuid
    {
        $tool = $this->toolRunner->available($scope, $context)[$body['name']] ?? null;

        if (null === $tool || ToolAccess::Propose !== $tool->declaration->access) {
            return null;
        }

        try {
            return $this->draftMeter->hold($scope->organisationId, $context->usageKind());
        } catch (DraftingOff $e) {
            $this->toolCallRecorder->record($scope, $body['sessionId'], $body['callId'], $body['name'], $args, ToolCallOutcome::Refused);

            if (AssistantContext::FloorPlan === $context) {
                throw FloorPlanCredits::short($this->draftMeter->drafting($scope->organisationId, $context->usageKind()), $e);
            }

            throw new ApiException(
                ErrorCode::DraftingOff,
                'assistant.drafting_off',
                [],
                $e,
                members: ['backOn' => $e->backOn->format('Y-m-d')],
                parameters: ['{date}' => DayAndMonth::words($e->backOn, $e->backOn->getTimezone()->getName(), $locale, $this->clock->now())],
            );
        }
    }

    /**
     * Delivered when the checked proposal keeps a part, or proposed nothing to begin with; every part left out, or no answer, gives the hold back. A floor plan with nothing on it is not charged either (sc-3996).
     *
     * @param array{sessionId: string, callId: string, name: string, ...} $body
     * @param ?array<string, mixed>                                       $result
     */
    private function settleDraft(?Uuid $hold, ToolScope $scope, AssistantContext $context, array $body, ?array $result): ?DraftCharge
    {
        if (null === $hold) {
            return null;
        }

        $delivered = null !== $result && ([] !== ($result['parts'] ?? []) || (AssistantContext::FloorPlan !== $context && [] === ($result['leftOut'] ?? [])));
        $issuer = $delivered ? $this->callTracer->issuer($scope->user, $scope->organisationId, $body['sessionId'], $body['callId']) : null;

        if (null === $issuer) {
            $this->draftMeter->release($hold);

            return null;
        }

        try {
            $charge = $this->draftMeter->charge($hold, $issuer, $context->usageKind());
        } catch (Throwable $e) {
            $this->draftMeter->release($hold);

            throw $e;
        }

        $this->interactionRecorder->delivered($issuer, $charge->recordId);

        return $charge;
    }

    /** @return array{credits: int, creditsLeft: int} what the proposal was charged, from its record, and the credits after it */
    private function charged(ToolScope $scope, AssistantContext $context, ?DraftCharge $charge): array
    {
        return ['credits' => $charge->credits ?? 0, 'creditsLeft' => $this->draftMeter->drafting($scope->organisationId, $context->usageKind())->creditsLeft];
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
