<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\SupportPermission;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Vec;

/** @extends ServiceEntityRepository<SupportGrant> */
final class SupportGrantRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SupportGrant::class);
    }

    public function findOneOf(User $user, SupportPermission $permission): ?SupportGrant
    {
        return $this->findOneBy(['user' => $user, 'permission' => $permission]);
    }

    /** @return list<SupportPermission> */
    public function permissionsOf(User $user): array
    {
        return Vec\map($this->findBy(['user' => $user], ['permission' => 'ASC']), static fn (SupportGrant $grant): SupportPermission => $grant->getPermission());
    }

    /** @return list<User> every account holding `$permission` */
    public function holdersOf(SupportPermission $permission): array
    {
        return Vec\map($this->findBy(['permission' => $permission]), static fn (SupportGrant $grant): User => $grant->getUser());
    }
}
