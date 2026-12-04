<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CueTextCode;
use App\Entity\EventLink;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CueTextCode> */
final class CueTextCodeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CueTextCode::class);
    }

    /** @return list<DateTimeImmutable> when each code for the link was sent, oldest first */
    public function sentFor(EventLink $link): array
    {
        return Type\vec(Type\instance_of(DateTimeImmutable::class))->coerce($this->getEntityManager()
            ->createQuery('SELECT c.sentAt FROM App\Entity\CueTextCode c WHERE c.link = :link ORDER BY c.sentAt ASC')
            ->setParameter('link', $link)
            ->getSingleColumnResult());
    }

    public function findNewestFor(EventLink $link): ?CueTextCode
    {
        return $this->findOneBy(['link' => $link], ['id' => 'DESC']);
    }

    public function findByWhatsAppMessage(string $messageId): ?CueTextCode
    {
        return $this->findOneBy(['whatsAppMessageId' => $messageId]);
    }

    public function findBySmsSid(string $sid): ?CueTextCode
    {
        return $this->findOneBy(['smsSid' => $sid]);
    }

    /** @return list<CueTextCode> not charged yet and sent before the given moment */
    public function findUnchargedSince(DateTimeImmutable $before): array
    {
        return Type\vec(Type\instance_of(CueTextCode::class))->coerce($this->createQueryBuilder('c')
            ->where('c.chargedAt IS NULL AND c.sentAt <= :before')
            ->setParameter('before', $before, Types::DATETIME_IMMUTABLE)
            ->getQuery()
            ->getResult());
    }
}
