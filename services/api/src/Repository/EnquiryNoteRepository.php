<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<EnquiryNote> */
final class EnquiryNoteRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, EnquiryNote::class);
    }

    /** @return list<EnquiryNote> newest first */
    public function findOn(Enquiry $enquiry): array
    {
        return $this->findBy(['enquiry' => $enquiry], ['writtenAt' => 'DESC', 'id' => 'DESC']);
    }

    public function findOneOn(Enquiry $enquiry, string $id): ?EnquiryNote
    {
        return Uuid::isValid($id) ? $this->findOneBy(['enquiry' => $enquiry, 'id' => $id]) : null;
    }
}
