<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\ContractInvoice;
use App\Entity\Invoice;
use App\Enum\InvoiceStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;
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

    /** @return list<ContractInvoice> those listed Due, the oldest due first */
    public function findDueOf(Uuid $organisationId): array
    {
        /** @var list<ContractInvoice> */
        return $this->listedDue()
            ->join('i.contract', 'c')
            ->andWhere('c.organisation = :organisation')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->addOrderBy('i.issuedAt', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** @return list<ContractInvoice> every invoice listed Due, for the hourly run */
    public function findDue(): array
    {
        /** @var list<ContractInvoice> */
        return $this->listedDue()->getQuery()->getResult();
    }

    public function isDue(ContractInvoice $invoice): bool
    {
        return null !== $this->listedDue()
            ->andWhere('i.id = :invoice')
            ->setParameter('invoice', $invoice->getId(), 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** Paid, Refunded and not listed are each not owed, so only Due is chased (sc-118532). */
    private function listedDue(): QueryBuilder
    {
        return $this->createQueryBuilder('i')
            ->join(Invoice::class, 'listed', 'WITH', 'listed.providerRef = i.providerRef')
            ->andWhere('listed.status = :due')
            ->setParameter('due', InvoiceStatus::Due->value)
            ->orderBy('i.dueOn', 'ASC');
    }
}
