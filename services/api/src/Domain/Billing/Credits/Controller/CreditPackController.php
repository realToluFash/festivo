<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits\Controller;

use App\Domain\Billing\Credits\CreditPacks;
use App\Entity\CreditPackPurchase;
use App\Entity\User;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** A pack opens the provider's hosted checkout at the catalogue's price; its credits arrive only by the provider's webhook (sc-3932). */
final readonly class CreditPackController
{
    public function __construct(
        private CreditPacks $creditPacks,
        private EntityManagerInterface $entityManager,
        private Security $security,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/billing/credit-packs', name: 'orgs_billing_credit_packs_checkout', methods: ['POST'])]
    #[InOrganisation(Permission::BillingManage)]
    public function checkout(Request $request, string $organisationId): JsonResponse
    {
        $body = Input::body($request, Type\shape(['credits' => Type\positive_int()]));
        $user = $this->security->getUser();
        $transactionId = $this->creditPacks->open(Uuid::fromString($organisationId), $body['credits'], $user instanceof User ? $user : null);

        return new JsonResponse(['checkout' => ['transactionId' => $transactionId]], Response::HTTP_CREATED);
    }

    /** Where the buyer's tab stands with its purchase: waiting until the provider's word, then bought or failed. */
    #[Route('/api/orgs/{organisationId}/billing/credit-packs/{transactionId}', name: 'orgs_billing_credit_packs_show', methods: ['GET'], requirements: ['transactionId' => '[A-Za-z0-9_]{1,64}'])]
    #[InOrganisation(Permission::BillingManage)]
    public function show(string $organisationId, string $transactionId): JsonResponse
    {
        $purchase = $this->entityManager->find(CreditPackPurchase::class, $transactionId);

        if (null === $purchase || !$purchase->getOrganisation()->getId()->equals(Uuid::fromString($organisationId))) {
            throw ApiException::notFound();
        }

        return new JsonResponse([
            'transactionId' => $purchase->getTransactionRef(),
            'credits' => $purchase->getCredits(),
            'status' => match (true) {
                null !== $purchase->getPaidAt() => 'bought',
                null !== $purchase->getFailedAt() => 'failed',
                default => 'waiting',
            },
        ]);
    }
}
