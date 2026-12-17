<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Enum\GuestMessageKind;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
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

    /** @return list<GuestMessage> */
    public function sentTo(Guest $guest, string $noticeType): array
    {
        $ids = Type\vec(Type\string())->coerce($this->getEntityManager()->getConnection()->fetchFirstColumn(<<<'SQL'
            SELECT m.id::text
              FROM guest_messages m
             WHERE m.event_id = :event AND m.went_at IS NOT NULL
               AND (
                   m.went_to @> jsonb_build_array(CAST(:guest AS text))
                   OR (m.went_to IS NULL AND EXISTS (
                       SELECT 1 FROM notification_deliveries d
                        WHERE d.type = :type AND d.source_id = m.id::text AND d.recipient_id = :guest
                   ))
               )
            SQL, ['event' => $guest->getEvent()->getId()->toRfc4122(), 'guest' => $guest->getId()->toRfc4122(), 'type' => $noticeType]));

        return [] === $ids ? [] : $this->findBy(['id' => $ids], ['wentAt' => 'ASC', 'id' => 'ASC']);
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
