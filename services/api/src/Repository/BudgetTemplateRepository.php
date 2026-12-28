<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BudgetTemplate;
use App\Entity\Organisation;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<BudgetTemplate> */
final class BudgetTemplateRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BudgetTemplate::class);
    }

    /** @return list<BudgetTemplate> most recent first */
    public function findIn(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['createdAt' => 'DESC', 'id' => 'DESC']);
    }

    public function findOneIn(Organisation $organisation, string $id): ?BudgetTemplate
    {
        return Uuid::isValid($id) ? $this->findOneBy(['organisation' => $organisation, 'id' => Uuid::fromString($id)]) : null;
    }

    /** Whether a template of the organisation other than `$own` has the name, ignoring case. */
    public function nameTaken(Organisation $organisation, string $name, ?BudgetTemplate $own = null): bool
    {
        $query = $this->createQueryBuilder('t')
            ->select('t.id')
            ->where('t.organisation = :organisation')
            ->andWhere('LOWER(t.name) = LOWER(:name)')
            ->setParameter('organisation', $organisation->getId(), 'uuid')
            ->setParameter('name', $name)
            ->setMaxResults(1);

        if (null !== $own) {
            $query->andWhere('t.id <> :own')->setParameter('own', $own->getId(), 'uuid');
        }

        return null !== $query->getQuery()->getOneOrNullResult();
    }
}
