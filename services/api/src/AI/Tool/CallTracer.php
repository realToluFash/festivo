<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\AssistantInteraction;
use App\Enum\Actor;
use Doctrine\ORM\EntityManagerInterface;

/** Whether an answer to this person, in this conversation and scope, asked for the call: one nobody was given is refused, so the endpoint is not a second read API (sc-79). */
final readonly class CallTracer
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    public function wasIssued(ToolScope $scope, string $sessionId, string $callId): bool
    {
        $query = $this->entityManager->createQueryBuilder()
            ->select('1')
            ->from(AssistantInteraction::class, 'i')
            ->where('i.actorType = :actor')
            ->andWhere('i.actorId = :user')
            ->andWhere('i.sessionId = :session')
            ->andWhere('i.toolCallId = :call')
            ->andWhere('i.organisationId = :organisation')
            ->setParameter('actor', Actor::User)
            ->setParameter('user', $scope->user->getId(), 'uuid')
            ->setParameter('session', $sessionId)
            ->setParameter('call', $callId)
            ->setParameter('organisation', $scope->organisationId, 'uuid')
            ->setMaxResults(1);

        if (null === $scope->eventId) {
            $query->andWhere('i.eventId IS NULL');
        } else {
            $query->andWhere('i.eventId = :event')->setParameter('event', $scope->eventId, 'uuid');
        }

        return [] !== $query->getQuery()->getScalarResult();
    }
}
