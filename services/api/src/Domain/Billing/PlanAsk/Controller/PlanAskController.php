<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Controller;

use App\Domain\Billing\PlanAsk\PlanAsks;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Policy\Authenticated;
use App\Http\Access\Policy\InEvent;
use App\Http\Access\Policy\InOrganisation;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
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
        private EventRepository $events,
    ) {
    }

    /** `#[Authenticated]`, not `#[InOrganisation]`: an invitee is no member yet, and anyone else is a 403 here (sc-100169). */
    #[Route('/api/orgs/{organisationId}/plan-asks', name: 'orgs_plan_asks', methods: ['POST'])]
    #[Authenticated]
    public function ask(Request $request, string $organisationId): JsonResponse
    {
        $user = $this->user();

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

    #[Route('/api/orgs/{organisationId}/enquiries/plan-asks', name: 'enquiries_plan_asks', methods: ['POST'])]
    #[InOrganisation(null)]
    public function enquiries(string $organisationId): JsonResponse
    {
        return new JsonResponse(['owners' => $this->planAsks->sendForFeature(
            Uuid::fromString($organisationId),
            $this->user(),
            PlanFeature::Enquiries,
        )]);
    }

    #[Route('/api/events/{eventId}/budget/margin/plan-asks', name: 'budget_margin_plan_asks', methods: ['POST'])]
    #[InEvent(Permission::BudgetMargin)]
    public function margin(string $eventId): JsonResponse
    {
        $event = $this->events->find($eventId) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse(['owners' => $this->planAsks->sendForFeature(
            $event->getOrganisation()->getId(),
            $this->user(),
            PlanFeature::Margin,
            $event,
        )]);
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated);
    }
}
