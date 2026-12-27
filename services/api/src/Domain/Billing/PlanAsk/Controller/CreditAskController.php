<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Controller;

use App\Domain\Billing\PlanAsk\CreditAsks;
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

final readonly class CreditAskController
{
    public function __construct(
        private Security $security,
        private CreditAsks $creditAsks,
    ) {
    }

    /** `#[Authenticated]`, not `#[InOrganisation]`: a person outside the organisation is a 403 here, not a 404 (sc-114844). */
    #[Route('/api/orgs/{organisationId}/credit-asks', name: 'orgs_credit_asks', methods: ['POST'])]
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
            'eventId' => Type\string(),
        ]));

        return new JsonResponse(['owners' => $this->creditAsks->send(Uuid::fromString($organisationId), $user, $body['eventId'])]);
    }
}
