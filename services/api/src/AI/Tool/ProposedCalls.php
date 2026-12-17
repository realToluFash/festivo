<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\AssistantToolCall;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ToolAccess;
use App\Enum\ToolCallOutcome;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A propose call answered to this person, in the conversation of this event or of its organisation, found by its call id (sc-3985). */
final readonly class ProposedCalls
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ToolRegistry $toolRegistry,
        private CallTracer $callTracer,
    ) {
    }

    /**
     * @param ?Uuid        $eventId the event the change is to, or none for a change to the organisation itself
     * @param ?ProposedFor $for     the one tool and thing the route accepts a call for, when it makes that thing
     */
    public function answered(User $user, string $callId, Uuid $organisationId, ?Uuid $eventId, ?ProposedFor $for = null): ?AcceptedProposal
    {
        $proposing = Vec\keys(Dict\filter($this->toolRegistry->all(), static fn (Tool $tool): bool => ToolAccess::Propose === $tool->declaration->access));

        if ([] === $proposing) {
            return null;
        }

        $calls = $this->entityManager->createQueryBuilder()
            ->select('c')
            ->from(AssistantToolCall::class, 'c')
            ->where('c.actorType = :actor')
            ->andWhere('c.actorId = :user')
            ->andWhere('c.callId = :call')
            ->andWhere('c.outcome = :answered')
            ->andWhere('c.organisationId = :organisation')
            ->andWhere('c.tool IN (:tools)')
            ->setParameter('actor', Actor::User)
            ->setParameter('user', $user->getId(), 'uuid')
            ->setParameter('call', $callId)
            ->setParameter('answered', ToolCallOutcome::Answered)
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('tools', $proposing)
            ->orderBy('c.occurredAt', 'DESC')
            ->setMaxResults(1);

        if (null === $eventId) {
            $calls->andWhere('c.eventId IS NULL');
        } else {
            $calls->andWhere('c.eventId IS NULL OR c.eventId = :event')->setParameter('event', $eventId, 'uuid');
        }

        $call = Type\nullable(Type\instance_of(AssistantToolCall::class))->coerce($calls->getQuery()->getOneOrNullResult());

        if (null === $call || (null !== $for && !$for->madeFor($call->getTool(), $call->getArguments()))) {
            return null;
        }

        $interactionId = $this->callTracer->issuer($user, $organisationId, $call->getSessionId(), $callId);

        return null === $interactionId ? null : new AcceptedProposal($callId, $interactionId, $call->getOccurredAt());
    }
}
