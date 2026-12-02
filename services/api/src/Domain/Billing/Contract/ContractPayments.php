<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Model\ChangedBy;
use App\Enum\ContractInvoiceStatus;
use App\Repository\ContractInvoiceRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;

/** The provider's word on a contract's invoice (sc-613): due, paid or past due, and what is still owed. Soirely never records a payment by hand. */
final readonly class ContractPayments
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private ContractStanding $contractStanding,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /**
     * Written in the caller's transaction, where the event's id is stored; flushed before the standing is read, which queries what is stored.
     *
     * @param ?int $owed what the provider says is still owed, null when it gives no figure
     *
     * @return bool false for an invoice Soirely did not issue, or an event older than the last applied
     */
    public function apply(string $invoiceRef, ContractInvoiceStatus $status, ?int $owed, string $eventId, DateTimeImmutable $occurredAt): bool
    {
        $invoice = $this->contractInvoiceRepository->findOneByProviderRef($invoiceRef);
        $last = $invoice?->getProviderUpdatedAt();

        if (null === $invoice || null !== $last && $occurredAt < $last) {
            return false;
        }

        $invoice->setStatus($status);
        $invoice->setOwed(ContractInvoiceStatus::Paid === $status ? 0 : $owed ?? $invoice->getOwed());
        $invoice->setProviderUpdatedAt($occurredAt);
        $this->entityManager->flush();

        $this->contractStanding->settle($invoice->getContract()->getOrganisation(), ChangedBy::provider($eventId, $occurredAt));

        return true;
    }
}
