<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Controller;

use App\Domain\Billing\PlanAsk\EnterpriseAsks;
use App\Domain\Billing\PlanAsk\Model\LockedPage;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** Ask an owner on a locked Enterprise page (sc-72241), for whoever may open the page. */
#[InOrganisation(Permission::OrganisationManage)]
final readonly class EnterpriseAskController
{
    public function __construct(
        private Security $security,
        private EnterpriseAsks $enterpriseAsks,
    ) {
    }

    #[Route('/api/orgs/{organisationId}/enterprise-asks', name: 'orgs_enterprise_asks', methods: ['POST'])]
    public function ask(Request $request, string $organisationId): JsonResponse
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated);
        }

        $body = Input::body($request, Type\shape(['page' => Type\backed_enum(LockedPage::class)]));

        return new JsonResponse($this->enterpriseAsks->send(Uuid::fromString($organisationId), $user, $body['page']));
    }
}
