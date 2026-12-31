<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\AccountDeletion;
use App\Entity\User;
use App\Enum\AppleRevocation;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<AccountDeletion> */
final class AccountDeletionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, AccountDeletion::class);
    }

    public function findOneFor(User $user): ?AccountDeletion
    {
        return $this->findOneBy(['user' => $user]);
    }

    public function findOneByProof(string $proofHash): ?AccountDeletion
    {
        return $this->findOneBy(['proofHash' => $proofHash]);
    }

    /** @return list<Uuid> oldest first, so the nearest deadline is met first */
    public function findAllIds(): array
    {
        return Vec\map(Type\vec(Type\string())->coerce(
            $this->createQueryBuilder('d')->select('d.id')->orderBy('d.acceptedAt', 'ASC')->getQuery()->getSingleColumnResult(),
        ), Uuid::fromString(...));
    }

    /** @return list<Uuid> those whose Apple authorisation is still to be revoked and was not tried since */
    public function findIdsWaitingOnApple(DateTimeImmutable $notTriedSince): array
    {
        return Vec\map(Type\vec(Type\string())->coerce(
            $this->createQueryBuilder('d')
                ->select('d.id')
                ->where('d.apple = :waiting')
                ->andWhere('d.appleTriedAt IS NULL OR d.appleTriedAt <= :since')
                ->setParameter('waiting', AppleRevocation::Waiting)
                ->setParameter('since', $notTriedSince, Types::DATETIME_IMMUTABLE)
                ->orderBy('d.acceptedAt', 'ASC')
                ->getQuery()
                ->getSingleColumnResult(),
        ), Uuid::fromString(...));
    }
}
