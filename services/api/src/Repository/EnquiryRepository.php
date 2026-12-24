<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Enquiry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Enum\EnquiryStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Enquiry> */
final class EnquiryRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Enquiry::class);
    }

    public function findOneInOrganisation(Organisation $organisation, string $id): ?Enquiry
    {
        return Uuid::isValid($id) ? $this->findOneBy(['organisation' => $organisation, 'id' => $id]) : null;
    }

    /**
     * Newest change first; `$assignedTo` narrows to one person's.
     *
     * @return list<Enquiry>
     */
    public function findListed(Organisation $organisation, EnquiryStatus $status, ?Membership $assignedTo): array
    {
        $criteria = ['organisation' => $organisation, 'status' => $status];

        if (null !== $assignedTo) {
            $criteria['assignedTo'] = $assignedTo;
        }

        return $this->findBy($criteria, ['changedAt' => 'DESC', 'id' => 'DESC']);
    }

    /**
     * Every match across Open, Won and Lost, newest change first as each tab is; `$assignedTo` narrows to one person's.
     *
     * @return list<Enquiry>
     */
    public function findSearched(Organisation $organisation, EnquirySearch $search, ?Membership $assignedTo): array
    {
        $query = $this->createQueryBuilder('e')
            ->where('e.organisation = :organisation')
            ->setParameter('organisation', $organisation)
            ->orderBy('e.changedAt', 'DESC')
            ->addOrderBy('e.id', 'DESC');

        $matches = ['FOLDED(e.clientName) LIKE FOLDED(:name)'];
        $query->setParameter('name', NameSearch::anywhere($search->name));

        if (null !== $search->phone) {
            $matches[] = 'e.phone = :phone';
            $query->setParameter('phone', $search->phone);
        }

        if (null !== $search->email) {
            $matches[] = 'LOWER(e.email) = :email';
            $query->setParameter('email', $search->email);
        }

        $query->andWhere($query->expr()->orX(...$matches));

        if (null !== $assignedTo) {
            $query->andWhere('e.assignedTo = :assignedTo')->setParameter('assignedTo', $assignedTo);
        }

        return Type\vec(Type\instance_of(Enquiry::class))->coerce($query->getQuery()->getResult());
    }

    /** @return array<string, int> each status's count, every status present */
    public function countByStatus(Organisation $organisation, ?Membership $assignedTo): array
    {
        $query = $this->createQueryBuilder('e')
            ->select('e.status AS status, COUNT(e.id) AS counted')
            ->where('e.organisation = :organisation')
            ->setParameter('organisation', $organisation)
            ->groupBy('e.status');

        if (null !== $assignedTo) {
            $query->andWhere('e.assignedTo = :assignedTo')->setParameter('assignedTo', $assignedTo);
        }

        $counts = [];

        foreach (EnquiryStatus::cases() as $status) {
            $counts[$status->value] = 0;
        }

        foreach (Type\vec(Type\shape(['status' => Type\backed_enum(EnquiryStatus::class), 'counted' => Type\int()]))->coerce($query->getQuery()->getArrayResult()) as $row) {
            $counts[$row['status']->value] = $row['counted'];
        }

        return $counts;
    }

    /** An Open enquiry from this E.164 number or this address (compared lower-cased), other than `$except`. */
    public function findOpenFrom(Organisation $organisation, ?string $phone, ?string $email, ?Uuid $except): ?Enquiry
    {
        if (null === $phone && null === $email) {
            return null;
        }

        $query = $this->createQueryBuilder('e')
            ->where('e.organisation = :organisation')
            ->andWhere('e.status = :open')
            ->setParameter('organisation', $organisation)
            ->setParameter('open', EnquiryStatus::Open)
            ->orderBy('e.changedAt', 'DESC')
            ->setMaxResults(1);

        $matches = [];

        if (null !== $phone) {
            $matches[] = 'e.phone = :phone';
            $query->setParameter('phone', $phone);
        }

        if (null !== $email) {
            $matches[] = 'LOWER(e.email) = :email';
            $query->setParameter('email', $email);
        }

        $query->andWhere($query->expr()->orX(...$matches));

        if (null !== $except) {
            $query->andWhere('e.id != :except')->setParameter('except', $except, 'uuid');
        }

        return Type\nullable(Type\instance_of(Enquiry::class))->coerce($query->getQuery()->getOneOrNullResult());
    }

    /** @return list<Enquiry> */
    public function findAssignedTo(Membership $membership): array
    {
        return $this->findBy(['assignedTo' => $membership]);
    }
}
