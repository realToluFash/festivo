<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CueText;
use App\Entity\CueTextNumber;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CueText> */
final class CueTextRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CueText::class);
    }

    /** @return list<CueText> */
    public function findFor(CueTextNumber $number): array
    {
        return Type\vec(Type\instance_of(CueText::class))->coerce($this->findBy(['number' => $number]));
    }
}
