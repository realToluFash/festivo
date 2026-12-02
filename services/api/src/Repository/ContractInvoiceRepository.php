<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\ContractInvoice;
use App\Enum\ContractInvoiceStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ContractInvoice> */
final class ContractInvoiceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ContractInvoice::class);
    }

    public function findOneByProviderRef(string $providerRef): ?ContractInvoice
    {
        return $this->findOneBy(['providerRef' => $providerRef]);
    }

    /** @return list<ContractInvoice> newest first, as Plan and billing lists them */
    public function findOf(Uuid $organisationId): array
    {
        /** @var list<ContractInvoice> */
        return $this->createQueryBuilder('i')
            ->join('i.contract', 'c')
            ->andWhere('c.organisation = :organisation')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('i.issuedAt', 'DESC')
            ->getQuery()
            ->getResult();
    }

    /** The invoice only when it is on one of this organisation's contracts. */
    public function findOneOf(Uuid $organisationId, Uuid $invoiceId): ?ContractInvoice
    {
        /** @var ?ContractInvoice */
        return $this->createQueryBuilder('i')
            ->join('i.contract', 'c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('i.id = :invoice')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('invoice', $invoiceId, 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** @return list<ContractInvoice> those not yet paid, the oldest due first */
    public function findUnpaidOf(Uuid $organisationId): array
    {
        /** @var list<ContractInvoice> */
        return $this->createQueryBuilder('i')
            ->join('i.contract', 'c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('i.status != :paid')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('paid', ContractInvoiceStatus::Paid->value)
            ->orderBy('i.dueOn', 'ASC')
            ->addOrderBy('i.issuedAt', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** @return list<ContractInvoice> every invoice not yet paid, for the hourly run */
    public function findUnpaid(): array
    {
        /** @var list<ContractInvoice> */
        return $this->createQueryBuilder('i')
            ->andWhere('i.status != :paid')
            ->setParameter('paid', ContractInvoiceStatus::Paid->value)
            ->orderBy('i.dueOn', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
