<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Model\ChangedBy;
use App\Repository\ContractInvoiceRepository;
use App\Repository\SubscriptionRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;

/** The provider's word on a contract's invoice (sc-613), once its listed invoice has taken it (sc-118532): what is still owed, and the organisation's standing from then. Soirely never records a payment by hand. */
final readonly class ContractPayments
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private ContractStanding $contractStanding,
        private SubscriptionRepository $subscriptionRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /**
     * Written in the caller's transaction, where the event's id is stored; flushed before the standing is read, which queries what is stored.
     *
     * @param ?int $owed what the provider says is still owed, null when it gives no figure
     *
     * @return bool false for an invoice Soirely did not issue
     */
    public function apply(string $invoiceRef, ?int $owed, ChangedBy $by): bool
    {
        $invoice = $this->contractInvoiceRepository->findOneByProviderRef($invoiceRef);

        if (null === $invoice) {
            return false;
        }

        if (null !== $owed) {
            $invoice->setOwed($owed);
        }

        $this->entityManager->flush();
        $organisation = $invoice->getContract()->getOrganisation();
        // Two invoices paid at the same moment would each still read the other Due, and neither would lift read-only.
        $this->entityManager->refresh($this->subscriptionRepository->findCurrentOf($organisation->getId()), LockMode::PESSIMISTIC_WRITE);
        $this->contractStanding->settle($organisation, static fn (): ChangedBy => $by);

        return true;
    }
}
