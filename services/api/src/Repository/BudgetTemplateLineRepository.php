<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BudgetTemplate;
use App\Entity\BudgetTemplateLine;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<BudgetTemplateLine> */
final class BudgetTemplateLineRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BudgetTemplateLine::class);
    }

    /** @return list<BudgetTemplateLine> in the order they were saved */
    public function findOf(BudgetTemplate $template): array
    {
        return $this->findBy(['template' => $template], ['id' => 'ASC']);
    }

    /**
     * @param list<BudgetTemplate> $templates
     *
     * @return array<string, int> each template's count of costs, by its id
     */
    public function countsOf(array $templates): array
    {
        if ([] === $templates) {
            return [];
        }

        /** @var list<array{id: string, costs: int|string}> $rows */
        $rows = $this->createQueryBuilder('l')
            ->select('IDENTITY(l.template) AS id, COUNT(l.id) AS costs')
            ->where('l.template IN (:templates)')
            ->setParameter('templates', $templates)
            ->groupBy('l.template')
            ->getQuery()
            ->getArrayResult();
        $counts = [];

        foreach ($rows as $row) {
            $counts[$row['id']] = (int) $row['costs'];
        }

        return $counts;
    }
}
