<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Controller;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Contract\ContractRecorder;
use App\Domain\Billing\Contract\ContractRules;
use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Enum\SupportPermission;
use App\Http\Access\Policy\Authenticated;
use App\Http\Access\Policy\SupportStaff;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\SubscriptionRepository;
use App\Repository\SupportGrantRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Soirely staff with the billing permission put an organisation on Enterprise by contract (sc-613), the support console's first action (epic 39). */
final readonly class StaffContractController
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private SupportGrantRepository $supportGrantRepository,
        private Catalogue $catalogue,
        private ContractRecorder $contractRecorder,
        private Security $security,
    ) {
    }

    /** What the signed-in account may do as staff, so the web shows only what it can use; empty for a customer. */
    #[Route('/api/support/me', name: 'support_me', methods: ['GET'])]
    #[Authenticated]
    public function me(): JsonResponse
    {
        return new JsonResponse(['permissions' => Vec\map(
            $this->supportGrantRepository->permissionsOf($this->staff()),
            static fn (SupportPermission $permission): string => $permission->value,
        )]);
    }

    #[Route('/api/support/organisations/{organisationId}/contract', name: 'support_contract_form', methods: ['GET'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function form(string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $currency = $subscription->getBillingAccount()->getCurrency();
        $catalogue = $this->catalogue->inForce();

        return new JsonResponse([
            'organisation' => ['id' => $organisation->getId()->toRfc4122(), 'name' => $organisation->getName()],
            'currency' => $currency,
            'catalogueVersion' => $catalogue->name,
            'listPrice' => $catalogue->plan(Plan::Enterprise)->price($currency)?->yearly,
            'staff' => $this->staff()->getName(),
        ]);
    }

    #[Route('/api/support/organisations/{organisationId}/contracts', name: 'support_contract_set_up', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function setUp(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $details = ContractRules::check(Input::body($request, ContractRules::shape()));

        try {
            $contract = $this->contractRecorder->record($organisation, $this->staff(), $details);
        } catch (InvoiceRefused $refused) {
            throw new ApiException(ErrorCode::Conflict, $refused->getMessage(), members: ['reason' => $refused->getMessage()]);
        }

        return new JsonResponse(['id' => $contract->getId()->toRfc4122(), 'startsOn' => $contract->getStartsOn()->format('Y-m-d')], Response::HTTP_CREATED);
    }

    private function organisation(string $organisationId): Organisation
    {
        return (Uuid::isValid($organisationId) ? $this->entityManager->find(Organisation::class, Uuid::fromString($organisationId)) : null)
            ?? throw ApiException::notFound('access.not_found');
    }

    private function staff(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new LogicException('The access layer lets only an account through.');
    }
}
