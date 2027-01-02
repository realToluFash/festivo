<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Invitation;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\InvitationStatus;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\Query;
use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Invitation> */
final class InvitationRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Invitation::class);
    }

    public function findOneByHash(string $tokenHash): ?Invitation
    {
        return $this->withOrganisation()->andWhere('i.tokenHash = :hash')->setParameter('hash', $tokenHash)->getQuery()->getOneOrNullResult();
    }

    public function findWithOrganisation(Uuid $id): ?Invitation
    {
        return $this->withOrganisation()->andWhere('i.id = :id')->setParameter('id', $id, 'uuid')->getQuery()->getOneOrNullResult();
    }

    /** Pending and not yet lapsed: each holds a team seat until it is answered (sc-3930). */
    public function countPendingIn(Organisation $organisation, DateTimeImmutable $now): int
    {
        return Type\int()->coerce($this->createQueryBuilder('i')
            ->select('COUNT(i.id)')
            ->andWhere('i.organisation = :organisation')
            ->andWhere('i.status = :pending')
            ->andWhere('i.expiresAt > :now')
            ->setParameter('organisation', $organisation)
            ->setParameter('pending', InvitationStatus::Pending)
            ->setParameter('now', $now, 'datetime_immutable')
            ->getQuery()
            ->getSingleScalarResult());
    }

    /** The one row the partial index allows, lapsed or not. Under a lock it is read again, since it may have changed during the wait. */
    public function findPending(Organisation $organisation, string $normalisedEmail, LockMode $lock = LockMode::NONE): ?Invitation
    {
        $query = $this->createQueryBuilder('i')
            ->andWhere('i.organisation = :organisation')
            ->andWhere('i.email = :email')
            ->andWhere('i.status = :pending')
            ->setParameter('organisation', $organisation)
            ->setParameter('email', $normalisedEmail)
            ->setParameter('pending', InvitationStatus::Pending)
            ->getQuery()
            ->setLockMode($lock);

        if (LockMode::NONE !== $lock) {
            $query->setHint(Query::HINT_REFRESH, true);
        }

        return $query->getOneOrNullResult();
    }

    /** @return list<Invitation> newest first */
    public function findForOrganisation(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['createdAt' => 'DESC', 'id' => 'DESC']);
    }

    /**
     * @param list<User> $users
     *
     * @return list<Invitation> the organisation's that these people accepted, newest first
     */
    public function findAcceptedBy(Organisation $organisation, array $users): array
    {
        if ([] === $users) {
            return [];
        }

        return Type\vec(Type\instance_of(Invitation::class))->coerce($this->createQueryBuilder('i')
            ->andWhere('i.organisation = :organisation')
            ->andWhere('i.acceptedBy IN (:users)')
            ->setParameter('organisation', $organisation)
            ->setParameter('users', $users)
            ->orderBy('i.createdAt', 'DESC')
            ->addOrderBy('i.id', 'DESC')
            ->getQuery()
            ->getResult());
    }

    /**
     * @param list<string> $normalisedEmails
     *
     * @return list<Invitation> still pending for any of these addresses, in organisations that still exist
     */
    public function findPendingTo(array $normalisedEmails): array
    {
        if ([] === $normalisedEmails) {
            return [];
        }

        return $this->createQueryBuilder('i')
            ->addSelect('o')
            ->innerJoin('i.organisation', 'o')
            ->andWhere('i.email IN (:emails)')
            ->andWhere('i.status = :pending')
            ->setParameter('emails', $normalisedEmails)
            ->setParameter('pending', InvitationStatus::Pending)
            ->orderBy('i.createdAt', 'DESC')
            ->addOrderBy('i.id', 'DESC')
            ->getQuery()
            ->getResult();
    }

    /** @return list<Invitation> */
    public function findPendingWithRole(Role $role): array
    {
        return $this->findBy(['role' => $role, 'status' => InvitationStatus::Pending]);
    }

    /** The soft-delete filter sits on the join, so an organisation deleted but restorable comes back null, as a purged one does, rather than as a proxy that cannot load. */
    private function withOrganisation(): QueryBuilder
    {
        return $this->createQueryBuilder('i')->addSelect('o')->leftJoin('i.organisation', 'o');
    }
}
