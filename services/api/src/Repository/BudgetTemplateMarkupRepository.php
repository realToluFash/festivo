<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BudgetTemplate;
use App\Entity\BudgetTemplateMarkup;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<BudgetTemplateMarkup> */
final class BudgetTemplateMarkupRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BudgetTemplateMarkup::class);
    }

    /** @return list<BudgetTemplateMarkup> */
    public function findOf(BudgetTemplate $template): array
    {
        return $this->findBy(['template' => $template], ['id' => 'ASC']);
    }
}
