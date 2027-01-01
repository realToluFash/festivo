<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\AI\Interfaces\AssistantSwitchInterface;
use App\Audit\Auditor;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Access\AccessListener;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Exception\ApiException;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpKernel\Event\ControllerEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Uid\Uuid;

/**
 * A change sent through the area's own route with `Assistant-Call-Id` accepts what that propose call proposed: once the route's access has passed, the call must be one answered to this person in this event or its organisation, and on a route that makes a thing, the one tool's call for that thing (sc-170796), or the request is refused before anything changes, as it is while the organisation has the assistant off (sc-3991) or its country is not served (sc-159250); the audit entry then names the interaction (sc-3985).
 */
#[AsEventListener(event: KernelEvents::CONTROLLER, priority: -16)]
final readonly class ProposalAcceptance
{
    public const string HEADER = 'Assistant-Call-Id';

    public const string PROPOSED_AT = '_assistant_proposed_at';

    /** A route default naming the one tool whose call the route accepts and the route parameter its argument of that name must equal (sc-170796), or null where the event is all it is for. */
    public const string FOR = '_assistant_call_for';

    public function __construct(
        private ProposedCalls $proposedCalls,
        private EventDirectoryInterface $eventDirectory,
        private Security $security,
        private AssistantSwitchInterface $assistantSwitch,
    ) {
    }

    public function __invoke(ControllerEvent $event): void
    {
        $request = $event->getRequest();
        $callId = $request->headers->get(self::HEADER);

        if (!$event->isMainRequest() || null === $callId) {
            return;
        }

        $user = $this->security->getUser();
        [$organisationId, $eventId] = $this->where($request);

        if (null !== $organisationId && null !== $this->assistantSwitch->notOfferedIn($organisationId)) {
            throw new ApiException(ErrorCode::AssistantNotOffered, 'assistant.not_offered');
        }

        if (null !== $organisationId && !$this->assistantSwitch->isOn($organisationId)) {
            throw new ApiException(ErrorCode::AssistantOff, 'assistant.off');
        }

        $accepted = $user instanceof User && null !== $organisationId
            ? $this->proposedCalls->answered($user, $callId, $organisationId, $eventId, $this->for($request))
            : null;

        $accepted ??= throw new ApiException(ErrorCode::BadRequest, 'assistant.call_unknown', parameters: ['{callId}' => $callId]);
        $request->attributes->set(Auditor::PROPOSED_IN, $accepted->interactionId);
        $request->attributes->set(self::PROPOSED_AT, $accepted->proposedAt);
    }

    private function for(Request $request): ?ProposedFor
    {
        $for = $request->attributes->get(self::FOR);

        if (!\is_array($for)) {
            return null;
        }

        [$tool, $argument] = Type\shape([Type\string(), Type\nullable(Type\string())])->coerce($for);
        $id = null === $argument ? null : $request->attributes->get($argument);

        return new ProposedFor($tool, $argument, \is_string($id) && Uuid::isValid($id) ? Uuid::fromString($id) : null);
    }

    /** @return array{?Uuid, ?Uuid} the organisation and event the route's access resolved */
    private function where(Request $request): array
    {
        $eventId = $request->attributes->get(AccessListener::EVENT);

        if ($eventId instanceof Uuid) {
            return [$this->eventDirectory->organisationOf($eventId), $eventId];
        }

        $organisationId = $request->attributes->get('organisationId');

        return \is_string($organisationId) && Uuid::isValid($organisationId) ? [Uuid::fromString($organisationId), null] : [null, null];
    }
}
