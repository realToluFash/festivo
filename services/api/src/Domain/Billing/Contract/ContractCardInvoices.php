<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Entity\ContractCardCancel;
use App\Entity\Invoice;
use App\Enum\InvoiceStatus;
use App\Repository\ContractCardCancelRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;

final readonly class ContractCardInvoices
{
    public function __construct(
        private ContractCardCancelRepository $cancels,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function cancelUnpaid(ContractCardCancel $cancel): void
    {
        $this->lock($cancel->getSubscriptionRef());
        $contract = $cancel->getContract();

        $this->entityManager->createQueryBuilder()
            ->update(Invoice::class, 'i')
            ->set('i.status', ':cancelled')
            ->where('i.subscriptionRef = :subscription')
            ->andWhere('i.contract = false')
            ->andWhere('i.status IN (:due, :failed)')
            ->andWhere('i.periodStartsAt >= :firstDay')
            ->setParameter('cancelled', InvoiceStatus::Cancelled->value)
            ->setParameter('subscription', $cancel->getSubscriptionRef())
            ->setParameter('due', InvoiceStatus::Due->value)
            ->setParameter('failed', InvoiceStatus::Failed->value)
            ->setParameter('firstDay', ContractCalendar::startOf($contract->getStartsOn(), $contract->getOrganisation()->getTimezone()), Types::DATETIME_IMMUTABLE)
            ->getQuery()
            ->execute();
    }

    /**
     * @param Closure(): bool $covered
     *
     * @return InvoiceStatus|false|null false skips the event, null unlists the invoice
     */
    public function statusFor(?InvoiceStatus $was, ?InvoiceStatus $incoming, bool $stale, Closure $covered): InvoiceStatus|false|null
    {
        $settled = [InvoiceStatus::Paid, InvoiceStatus::Refunded];

        if (Iter\contains($settled, $incoming)) {
            return !$stale || InvoiceStatus::Cancelled === $was ? $incoming : false;
        }

        if ($stale) {
            return false;
        }

        if ($covered()) {
            if (Iter\contains($settled, $was)) {
                return false;
            }

            if (null !== $incoming || Iter\contains([InvoiceStatus::Due, InvoiceStatus::Failed], $was)) {
                return InvoiceStatus::Cancelled;
            }
        }

        return InvoiceStatus::Cancelled === $was ? InvoiceStatus::Cancelled : $incoming;
    }

    public function covers(string $subscriptionRef, ?DateTimeImmutable $startsAt): bool
    {
        $this->lock($subscriptionRef);
        $cancel = $this->cancels->findOneBy(['subscriptionRef' => $subscriptionRef]);

        if (null === $cancel || null === $startsAt) {
            return false;
        }

        $contract = $cancel->getContract();

        return $startsAt >= ContractCalendar::startOf($contract->getStartsOn(), $contract->getOrganisation()->getTimezone());
    }

    private function lock(string $subscriptionRef): void
    {
        // A webhook and the term starting must agree which one records an unpaid invoice as Cancelled.
        $this->entityManager->getConnection()->executeQuery(
            "SELECT pg_advisory_xact_lock(hashtext('contract_card_invoices'), hashtext(:subscription))",
            ['subscription' => $subscriptionRef],
        );
    }
}
