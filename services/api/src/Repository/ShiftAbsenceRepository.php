<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\ShiftAbsence;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ShiftAbsence> */
final class ShiftAbsenceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ShiftAbsence::class);
    }

    public function findOneOn(StaffShift $shift, StaffMember $person): ?ShiftAbsence
    {
        return $this->findOneBy(['shift' => $shift, 'staffMember' => $person]);
    }

    /** @return list<ShiftAbsence> */
    public function findOfPerson(StaffMember $person): array
    {
        return $this->findBy(['staffMember' => $person]);
    }

    /** @return list<ShiftAbsence> */
    public function findOnEvent(Event $event): array
    {
        /** @var list<ShiftAbsence> */
        return $this->createQueryBuilder('a')
            ->innerJoin('a.shift', 's')
            ->innerJoin('s.job', 'j')
            ->where('j.event = :event')
            ->setParameter('event', $event->getId(), 'uuid')
            ->getQuery()
            ->getResult();
    }
}
