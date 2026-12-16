<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Enum\GuestMessageKind;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<GuestMessage> */
final class GuestMessageRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestMessage::class);
    }

    public function findOneOn(Event $event, string $id): ?GuestMessage
    {
        return Uuid::isValid($id) ? $this->findOneBy(['event' => $event, 'id' => $id]) : null;
    }

    /** @return list<GuestMessage> newest first: each message to many and each invitation, never an answer in a guest's conversation (sc-3976) */
    public function findOn(Event $event): array
    {
        /** @var list<GuestMessage> */
        return $this->createQueryBuilder('m')
            ->where('m.event = :event')
            ->andWhere('m.kind != :answer')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('answer', GuestMessageKind::Answer->value)
            ->orderBy('m.createdAt', 'DESC')
            ->addOrderBy('m.id', 'DESC')
            ->getQuery()
            ->getResult();
    }

    /** @return list<GuestMessage> oldest first: the answers the hosts wrote in this event's guests' conversations */
    public function findAnswersOn(Event $event): array
    {
        /** @var list<GuestMessage> */
        return $this->createQueryBuilder('m')
            ->where('m.event = :event')
            ->andWhere('m.kind = :answer')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('answer', GuestMessageKind::Answer->value)
            ->orderBy('m.createdAt', 'ASC')
            ->addOrderBy('m.id', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
