<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BillingAccount;
use App\Entity\CreditCorrection;
use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;

/** @extends ServiceEntityRepository<CreditCorrection> */
final class CreditCorrectionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CreditCorrection::class);
    }

    /** @return list<CreditCorrection> newest first */
    public function findAwaitingOn(BillingAccount $account): array
    {
        return $this->findBy(['billingAccount' => $account, 'status' => CreditCorrectionStatus::Awaiting], ['askedAt' => 'DESC', 'id' => 'DESC']);
    }

    /** @return array<string, array{channel: string, date: string, units: int}> the line each applied credit back corrects, by the id of the ledger line it wrote */
    public function linesCorrectedOn(BillingAccount $account): array
    {
        $rows = Type\vec(Type\shape(['entry' => Type\string(), 'channel' => Type\string(), 'date' => Type\string(), 'units' => Type\int()]))->coerce($this->getEntityManager()->getConnection()->fetchAllAssociative(
            <<<'SQL'
                SELECT e.id::text AS entry, c.channel, to_char(c.line_date, 'YYYY-MM-DD') AS date, c.line_units AS units
                FROM credit_corrections c
                JOIN credit_ledger_entries e ON e.reference = :prefix || c.id::text AND e.kind = 'refunded'
                WHERE c.billing_account_id = :account AND c.kind = :kind AND c.status = :applied
                SQL,
            ['prefix' => CreditCorrection::REFERENCE, 'account' => $account->getId()->toRfc4122(), 'kind' => CreditCorrectionKind::CreditBack->value, 'applied' => CreditCorrectionStatus::Applied->value],
        ));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [$row['entry'], ['channel' => $row['channel'], 'date' => $row['date'], 'units' => $row['units']]]));
    }
}
