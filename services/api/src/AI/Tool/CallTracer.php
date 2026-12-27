<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\AssistantInteraction;
use App\Entity\User;
use App\Enum\Actor;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/** Whether an answer to this person, in this conversation and scope, asked for the call: one nobody was given is refused, so the endpoint is not a second read API (sc-79). */
final readonly class CallTracer
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    /** @return ?string the context of the turn that issued the call, as it was recorded; null when no turn did */
    public function contextOf(ToolScope $scope, string $sessionId, string $callId): ?string
    {
        $query = $this->entityManager->createQueryBuilder()
            ->select('i.context')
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
            ->orderBy('i.id', 'DESC')
            ->setMaxResults(1);

        if (null === $scope->eventId) {
            $query->andWhere('i.eventId IS NULL');
        } else {
            $query->andWhere('i.eventId = :event')->setParameter('event', $scope->eventId, 'uuid');
        }

        $context = $query->getQuery()->getScalarResult()[0]['context'] ?? null;

        return \is_string($context) ? $context : null;
    }

    /** The interaction whose answer to this person, in this conversation and organisation, issued the call; a proposal accepted from it is audited against it (sc-3985). */
    public function issuer(User $user, Uuid $organisationId, string $sessionId, string $callId): ?Uuid
    {
        $issued = $this->entityManager->createQueryBuilder()
            ->select('i.id')
            ->from(AssistantInteraction::class, 'i')
            ->where('i.actorType = :actor')
            ->andWhere('i.actorId = :user')
            ->andWhere('i.sessionId = :session')
            ->andWhere('i.toolCallId = :call')
            ->andWhere('i.organisationId = :organisation')
            ->setParameter('actor', Actor::User)
            ->setParameter('user', $user->getId(), 'uuid')
            ->setParameter('session', $sessionId)
            ->setParameter('call', $callId)
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('i.id', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getScalarResult();
        $id = $issued[0]['id'] ?? null;

        return match (true) {
            $id instanceof Uuid => $id,
            \is_string($id) => Uuid::fromString($id),
            default => null,
        };
    }
}
