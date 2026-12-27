<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Organisation;
use App\Entity\TermsAcceptance;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<TermsAcceptance> */
final class TermsAcceptanceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, TermsAcceptance::class);
    }

    public function findOneOf(Organisation $organisation): ?TermsAcceptance
    {
        return $this->findOneBy(['organisationId' => $organisation->getId()]);
    }
}
