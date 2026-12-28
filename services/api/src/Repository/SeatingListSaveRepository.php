<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\SeatingListSave;
use App\Entity\SeatingPlan;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use SensitiveParameter;

/** @extends ServiceEntityRepository<SeatingListSave> */
final class SeatingListSaveRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SeatingListSave::class);
    }

    public function findWith(SeatingPlan $plan, User $by, #[SensitiveParameter] string $token): ?SeatingListSave
    {
        return $this->findOneBy(['plan' => $plan, 'savedBy' => $by, 'token' => $token]);
    }
}
