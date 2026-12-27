<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Controller;

use App\Domain\Billing\Contract\ContractCalendar;
use App\Domain\Billing\Contract\ContractPrice;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use Psr\Clock\ClockInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Plan and billing on a contract (sc-613): the term as the customer agreed it, without the discount; its invoices are in Tax and invoices' one list (sc-3940). */
final readonly class ContractController
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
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
        ]);
    }
}
