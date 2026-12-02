<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Controller;

use App\Domain\Billing\Contract\ContractCalendar;
use App\Domain\Billing\Contract\ContractPrice;
use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Entity\ContractInvoice;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Repository\ContractInvoiceRepository;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Plan and billing on a contract (sc-613): the term as the customer agreed it, without the discount, and the provider's invoices, newest first. */
final readonly class ContractController
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private ContractInvoiceRepository $contractInvoiceRepository,
        private InvoiceProviderInterface $invoiceProvider,
        private ClockInterface $clock,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/contract', name: 'orgs_billing_contract', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function contract(string $organisationId): JsonResponse
    {
        $id = Uuid::fromString($organisationId);
        $organisation = $this->subscriptionRepository->findCurrentOf($id)->getOrganisation();
        $contract = $this->contractRepository->findRunningOf($id);

        return new JsonResponse([
            'today' => ContractCalendar::today($this->clock->now(), $organisation->getTimezone())->format('Y-m-d'),
            'contract' => null === $contract ? null : [
                'startsOn' => $contract->getStartsOn()->format('Y-m-d'),
                'endsOn' => $contract->getEndsOn()->format('Y-m-d'),
                'price' => ContractPrice::charged($contract->getPrice(), $contract->getDiscountBasisPoints()),
                'currency' => $contract->getCurrency(),
                'paymentTerms' => $contract->getPaymentTerms()->value,
                'purchaseOrder' => $contract->getPurchaseOrder(),
                'billingContacts' => $contract->getBillingContacts(),
            ],
            'invoices' => Vec\map($this->contractInvoiceRepository->findOf($id), static fn (ContractInvoice $invoice): array => [
                'id' => $invoice->getId()->toRfc4122(),
                'issuedOn' => ContractCalendar::today($invoice->getIssuedAt(), $organisation->getTimezone())->format('Y-m-d'),
                'dueOn' => $invoice->getDueOn()->format('Y-m-d'),
                'total' => $invoice->getTotal(),
                'owed' => $invoice->getOwed(),
                'currency' => $invoice->getCurrency(),
                'status' => $invoice->getStatus()->value,
            ]),
        ]);
    }

    /** The provider's PDF, at an address it keeps for a short while, so each Download asks afresh. */
    #[Route('/api/orgs/{organisationId}/billing/contract/invoices/{invoiceId}/pdf', name: 'orgs_billing_contract_invoice_pdf', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function pdf(string $organisationId, string $invoiceId): JsonResponse
    {
        $invoice = Uuid::isValid($invoiceId) ? $this->contractInvoiceRepository->find(Uuid::fromString($invoiceId)) : null;

        if (null === $invoice || !$invoice->getContract()->getOrganisation()->getId()->equals(Uuid::fromString($organisationId))) {
            throw ApiException::notFound('access.not_found');
        }

        return new JsonResponse(['url' => $this->invoiceProvider->pdfUrl($invoice->getProviderRef())]);
    }
}
