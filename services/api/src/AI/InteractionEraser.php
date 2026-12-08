<?php

declare(strict_types=1);

namespace App\AI;

use App\Entity\AssistantInteraction;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Erases what was said and keeps the rest of the row, which the meter (sc-3989) reads; an erased row keeps its first erasure time (sc-127459). */
final readonly class InteractionEraser
{
    public const string AFTER = '-30 days';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many rows were erased */
    public function eraseDue(): int
    {
        return $this->erase(
            $this->unerased()
                ->andWhere('i.occurredAt < :before')
                ->setParameter('before', $this->clock->now()->modify(self::AFTER), Types::DATETIME_IMMUTABLE),
        );
    }

    /** @return int how many rows were erased */
    public function eraseForEvent(Uuid $eventId): int
    {
        return $this->erase($this->unerased()->andWhere('i.eventId = :event')->setParameter('event', $eventId, 'uuid'));
    }

    /** @return int how many rows were erased */
    public function eraseForOrganisation(Uuid $organisationId): int
    {
        return $this->erase($this->unerased()->andWhere('i.organisationId = :organisation')->setParameter('organisation', $organisationId, 'uuid'));
    }

    private function unerased(): QueryBuilder
    {
        return $this->entityManager->createQueryBuilder()
            ->update(AssistantInteraction::class, 'i')
            ->set('i.systemPrompt', 'NULL')
            ->set('i.userPrompt', 'NULL')
            ->set('i.resourceContext', 'NULL')
            ->set('i.response', 'NULL')
            ->set('i.textErasedAt', ':now')
            ->setParameter('now', $this->clock->now(), Types::DATETIME_IMMUTABLE)
            ->where('i.textErasedAt IS NULL');
    }

    private function erase(QueryBuilder $update): int
    {
        return (int) $update->getQuery()->execute();
    }
}
