<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\NoticeEvidence;
use App\Entity\Organisation;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<NoticeEvidence> */
final class NoticeEvidenceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, NoticeEvidence::class);
    }

    /** @return list<NoticeEvidence> newest first */
    public function findOf(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['enteredAt' => 'DESC', 'id' => 'DESC']);
    }
}
