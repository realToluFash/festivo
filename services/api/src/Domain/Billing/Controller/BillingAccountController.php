<?php

declare(strict_types=1);

namespace App\Domain\Billing\Controller;

use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Repository\SubscriptionRepository;
use Psl\Iter;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Who pays for the organisation's subscription, and for every other organisation on the account (sc-3944): its Owners and Admins only, where the plan and status are any member's (sc-3927). */
final readonly class BillingAccountController
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing-account', name: 'orgs_billing_account', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function show(string $organisationId): JsonResponse
    {
        $account = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId))->getBillingAccount();
        $method = $account->getPaymentMethodType();

        return new JsonResponse([
            'contactEmail' => $account->getContactEmail(),
            'currency' => $account->getCurrency(),
            'countryCode' => $account->getCountryCode(),
            'taxId' => $account->getTaxId(),
            'creditBalance' => $account->getCreditBalance(),
            'organisations' => Iter\count($this->subscriptionRepository->findOn($account)),
            // Only what the provider returns (sc-3933): a card's brand (null for unknown), last four and expiry, a wallet's type alone.
            'paymentMethod' => null === $method ? null : [
                'type' => $method->value,
                'brand' => $account->getCardBrand(),
                'last4' => $account->getCardLast4(),
                'expiryMonth' => $account->getCardExpiryMonth(),
                'expiryYear' => $account->getCardExpiryYear(),
            ],
        ]);
    }
}
