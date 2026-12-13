<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Organisation;
use App\Entity\SeatingLayout;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<SeatingLayout> */
final class SeatingLayoutRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SeatingLayout::class);
    }

    public function findOneInOrganisation(Organisation $organisation, Uuid $id): ?SeatingLayout
    {
        return $this->findOneBy(['organisation' => $organisation, 'id' => $id]);
    }

    /** @return list<SeatingLayout> in the order they were saved */
    public function findInOrganisation(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['id' => 'ASC']);
    }
}
