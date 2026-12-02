<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Controller;

use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Billing\Tax\TaxIds;
use App\Entity\BillingAccount;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ShapeRefusal;
use App\Http\Input;
use App\Repository\SubscriptionRepository;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Tax and invoices' Tax ID (sc-3940): read with billing.read, added and removed with billing.manage. */
final readonly class TaxIdController
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private CountryTable $countryTable,
        private TaxIds $taxIds,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/tax-id', name: 'orgs_billing_tax_id', methods: ['GET'])]
    #[InOrganisation(Permission::BillingRead)]
    public function show(string $organisationId): JsonResponse
    {
        return new JsonResponse($this->read($this->account($organisationId)));
    }

    #[Route('/api/orgs/{organisationId}/billing/tax-id', name: 'orgs_billing_tax_id_add', methods: ['PUT'])]
    #[InOrganisation(Permission::BillingManage)]
    public function add(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape([
            'countryCode' => Type\non_empty_string(),
            'number' => Type\non_empty_string(),
        ]));
        $number = Str\trim($body['number']);

        if ('' === $number) {
            throw new ShapeRefusal('number');
        }

        $subscription = $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId));
        $this->taxIds->add($subscription, $body['countryCode'], Str\slice($number, 0, 64));

        return new JsonResponse($this->read($subscription->getBillingAccount()));
    }

    #[Route('/api/orgs/{organisationId}/billing/tax-id', name: 'orgs_billing_tax_id_remove', methods: ['DELETE'])]
    #[InOrganisation(Permission::BillingManage)]
    public function remove(string $organisationId): Response
    {
        $this->taxIds->remove($this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId)));

        return new Response(null, Response::HTTP_NO_CONTENT);
    }

    private function account(string $organisationId): BillingAccount
    {
        return $this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId))->getBillingAccount();
    }

    /** @return array<string, mixed> */
    private function read(BillingAccount $account): array
    {
        $number = $account->getTaxId();
        $country = $account->getTaxIdCountryCode() ?? $account->getCountryCode();

        return [
            'taxId' => null === $number ? null : [
                'number' => $number,
                'countryCode' => $country,
                'taxName' => $this->countryTable->of($country)->taxName->value,
            ],
            'accountCountryCode' => $account->getCountryCode(),
            'countries' => Vec\map(
                $this->countryTable->offeringTaxId(),
                fn (string $code): array => ['code' => $code, 'taxName' => $this->countryTable->of($code)->taxName->value],
            ),
        ];
    }
}
