<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Interfaces\FloorPlanFilesInterface;
use App\Entity\AssistantGuestReference;
use App\Entity\AssistantInteraction;
use App\Entity\AssistantToolCall;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Erases what was said, and after 30 days who said it (sc-206829), and keeps the rest of the row, which the meter (sc-3989) reads; an erased row keeps its first erasure time (sc-127459). */
final readonly class InteractionEraser
{
    public const string AFTER = '-30 days';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private FloorPlanFilesInterface $floorPlanFiles,
    ) {
    }

    /** @return int how many were erased, turns, tool calls, guest references and floor plans */
    public function eraseDue(): int
    {
        $before = $this->clock->now()->modify(self::AFTER);

        return $this->erase($this->identifiable()->andWhere('i.occurredAt < :before')->setParameter('before', $before, Types::DATETIME_IMMUTABLE))
            + $this->erase($this->identifiableCalls()->andWhere('c.occurredAt < :before')->setParameter('before', $before, Types::DATETIME_IMMUTABLE))
            + $this->erase($this->references()->where('r.createdAt < :before')->setParameter('before', $before, Types::DATETIME_IMMUTABLE))
            + $this->floorPlanFiles->eraseDue();
    }

    /** @return int how many were erased, turns, tool calls, guest references and floor plans */
    public function eraseForEvent(Uuid $eventId): int
    {
        return $this->erase($this->unerased()->andWhere('i.eventId = :event')->setParameter('event', $eventId, 'uuid'))
            + $this->erase($this->unerasedCalls()->andWhere('c.eventId = :event')->setParameter('event', $eventId, 'uuid'))
            + $this->erase($this->references()->where('r.eventId = :event')->setParameter('event', $eventId, 'uuid'))
            + $this->floorPlanFiles->eraseForEvent($eventId);
    }

    /** @return int how many were erased, turns, tool calls, guest references and floor plans */
    public function eraseForOrganisation(Uuid $organisationId): int
    {
        return $this->erase($this->unerased()->andWhere('i.organisationId = :organisation')->setParameter('organisation', $organisationId, 'uuid'))
            + $this->erase($this->unerasedCalls()->andWhere('c.organisationId = :organisation')->setParameter('organisation', $organisationId, 'uuid'))
            + $this->erase($this->references()->where('r.organisationId = :organisation')->setParameter('organisation', $organisationId, 'uuid'))
            + $this->floorPlanFiles->eraseForOrganisation($organisationId);
    }

    /** @return int how many were erased, turns, tool calls, guest references and floor plans */
    public function eraseForAccount(Uuid $userId): int
    {
        return $this->erase($this->identifiable()->where('i.actorId = :user')->setParameter('user', $userId, 'uuid'))
            + $this->erase($this->identifiableCalls()->where('c.actorId = :user')->setParameter('user', $userId, 'uuid'))
            + $this->erase($this->references()->where('r.userId = :user')->setParameter('user', $userId, 'uuid'))
            + $this->floorPlanFiles->eraseForAccount($userId);
    }

    /** Every turn that still holds its text or its actor, one whose text went in an earlier run included. */
    private function identifiable(): QueryBuilder
    {
        return $this->unerased()
            ->set('i.actorId', 'NULL')
            ->set('i.actorLabel', 'NULL')
            ->where('i.textErasedAt IS NULL OR i.actorId IS NOT NULL OR i.actorLabel IS NOT NULL');
    }

    private function identifiableCalls(): QueryBuilder
    {
        return $this->unerasedCalls()
            ->set('c.actorId', 'NULL')
            ->where('c.argumentsErasedAt IS NULL OR c.actorId IS NOT NULL');
    }

    private function unerased(): QueryBuilder
    {
        return $this->entityManager->createQueryBuilder()
            ->update(AssistantInteraction::class, 'i')
            ->set('i.systemPrompt', 'NULL')
            ->set('i.userPrompt', 'NULL')
            ->set('i.resourceContext', 'NULL')
            ->set('i.response', 'NULL')
            ->set('i.textErasedAt', 'COALESCE(i.textErasedAt, :now)')
            ->setParameter('now', $this->clock->now(), Types::DATETIME_IMMUTABLE)
            ->where('i.textErasedAt IS NULL');
    }

    /** A tool call's arguments go with its conversation's text; which tool was called, how it went and when stay (sc-79). */
    private function unerasedCalls(): QueryBuilder
    {
        return $this->entityManager->createQueryBuilder()
            ->update(AssistantToolCall::class, 'c')
            ->set('c.arguments', 'NULL')
            ->set('c.argumentsErasedAt', 'COALESCE(c.argumentsErasedAt, :now)')
            ->setParameter('now', $this->clock->now(), Types::DATETIME_IMMUTABLE)
            ->where('c.argumentsErasedAt IS NULL');
    }

    /** A conversation's guest references go with its text, the whole row: without the text there is nothing left to read them back into (sc-3984). */
    private function references(): QueryBuilder
    {
        return $this->entityManager->createQueryBuilder()->delete(AssistantGuestReference::class, 'r');
    }

    private function erase(QueryBuilder $update): int
    {
        return (int) $update->getQuery()->execute();
    }
}
