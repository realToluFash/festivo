<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Controller;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Contract\ContractOffer;
use App\Domain\Billing\Contract\ContractRecorder;
use App\Domain\Billing\Contract\ContractRules;
use App\Domain\Billing\Contract\ContractSaves;
use App\Domain\Billing\Contract\Exception\InvoiceCancelled;
use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Entity\Contract;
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
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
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
        private ContractSaves $contractSaves,
        private ContractOffer $contractOffer,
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
    public function form(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $currency = $subscription->getBillingAccount()->getCurrency();
        $catalogue = $this->catalogue->inForce();
        $price = $catalogue->plan(Plan::Enterprise)->price($currency);
        $input = Input::query($request, Type\shape([
            'startsOn' => Type\optional(Type\string()),
            'endsOn' => Type\optional(Type\string()),
        ]));
        $quote = null;

        if (isset($input['startsOn']) || isset($input['endsOn'])) {
            [$startsOn, $endsOn] = ContractRules::quoteTerm($input['startsOn'] ?? '', $input['endsOn'] ?? '');
            $quote = $this->contractOffer->quote($organisation, $startsOn, $endsOn, $price);
        }

        return new JsonResponse([
            'organisation' => ['id' => $organisation->getId()->toRfc4122(), 'name' => $organisation->getName()],
            'currency' => $currency,
            'catalogueVersion' => $catalogue->name,
            'listPrice' => $price?->yearly,
            'quote' => $quote,
            'staff' => $this->staff()->getName(),
        ]);
    }

    #[Route('/api/support/organisations/{organisationId}/contracts', name: 'support_contract_set_up', methods: ['POST'])]
    #[SupportStaff(SupportPermission::Billing)]
    public function setUp(Request $request, string $organisationId): JsonResponse
    {
        $organisation = $this->organisation($organisationId);
        $sent = $this->contractSaves->sent($request);
        $staff = $this->staff();

        return $this->contractSaves->once($organisation, $staff, $sent, function () use ($request, $organisation, $staff, $sent): Contract {
            $details = ContractRules::check(Input::body($request, ContractRules::shape()));

            try {
                return $this->contractRecorder->record($organisation, $staff, $details, $sent);
            } catch (InvoiceRefused $refused) {
                throw new ApiException(ErrorCode::Conflict, $refused->getMessage(), members: ['reason' => $refused->getMessage()]);
            } catch (InvoiceCancelled $cancelled) {
                throw new ApiException(ErrorCode::InternalError, 'contract.invoice_cancelled', [], $cancelled, members: ['invoice' => 'cancelled']);
            }
        });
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
