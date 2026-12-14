<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\WhatsAppRateCard;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<WhatsAppRateCard> */
final class WhatsAppRateCardRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, WhatsAppRateCard::class);
    }

    /** The card that started to apply last; of two loaded late in the same second, the one Meta dates later. */
    public function findInForce(DateTimeImmutable $at): ?WhatsAppRateCard
    {
        return $this->createQueryBuilder('c')
            ->where('c.appliesFrom <= :at')
            ->setParameter('at', $at->setTimezone(new DateTimeZone('UTC')), Types::DATETIME_IMMUTABLE)
            ->orderBy('c.appliesFrom', 'DESC')
            ->addOrderBy('c.effectiveOn', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /**
     * Cards loaded to apply after `$at`, in the order they will start to apply.
     *
     * @return list<WhatsAppRateCard>
     */
    public function findApplyingAfter(DateTimeImmutable $at): array
    {
        return $this->createQueryBuilder('c')
            ->where('c.appliesFrom > :at')
            ->setParameter('at', $at->setTimezone(new DateTimeZone('UTC')), Types::DATETIME_IMMUTABLE)
            ->orderBy('c.appliesFrom', 'ASC')
            ->addOrderBy('c.effectiveOn', 'ASC')
            ->getQuery()
            ->getResult();
    }

    public function findOneEffectiveOn(DateTimeImmutable $date): ?WhatsAppRateCard
    {
        return $this->createQueryBuilder('c')
            ->where('c.effectiveOn = :date')
            ->setParameter('date', $date, Types::DATE_IMMUTABLE)
            ->getQuery()
            ->getOneOrNullResult();
    }
}
