<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Controller;

use App\Domain\Billing\PlanAsk\PlanAsks;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Access\Policy\Authenticated;
use App\Http\Exception\ApiException;
use App\Http\Input;
use Psl\Type;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

final readonly class PlanAskController
{
    public function __construct(
        private Security $security,
        private PlanAsks $planAsks,
    ) {
    }

    /** `#[Authenticated]`, not `#[InOrganisation]`: an invitee is no member yet, and anyone else is a 403 here (sc-100169). */
    #[Route('/api/orgs/{organisationId}/plan-asks', name: 'orgs_plan_asks', methods: ['POST'])]
    #[Authenticated]
    public function ask(Request $request, string $organisationId): JsonResponse
    {
        $user = $this->security->getUser();

        if (!$user instanceof User) {
            throw new ApiException(ErrorCode::Unauthenticated);
        }

        if (!Uuid::isValid($organisationId)) {
            throw ApiException::forbidden();
        }

        $body = Input::body($request, Type\shape([
            'limit' => Type\string(),
            'eventId' => Type\optional(Type\string()),
            'needed' => Type\optional(Type\uint()),
        ]));

        return new JsonResponse(['owners' => $this->planAsks->send(
            Uuid::fromString($organisationId),
            $user,
            $body['limit'],
            $body['eventId'] ?? null,
            $body['needed'] ?? null,
        )]);
    }
}
