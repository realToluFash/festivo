<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\CeilingEditor;
use App\Domain\Budget\CeilingRules;
use App\Domain\Budget\Http\BudgetSerialiser;
use App\Domain\Budget\QuantityResolver;
use App\Domain\Budget\WhatIfRules;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** An event's budget as a range and a cost per head (sc-84), a view computed from the lines and the head counts, with the ceilings it is held against (sc-90). */
final readonly class BudgetController
{
    public function __construct(
        private EventRepository $eventRepository,
        private BudgetSerialiser $budgetSerialiser,
        private QuantityResolver $quantityResolver,
        private WhatIfRules $whatIfRules,
        private CeilingEditor $ceilingEditor,
        private Security $security,
    ) {
    }

    #[Route('/api/events/{eventId}/budget', name: 'budget_range', methods: ['GET'])]
    #[InEvent(Permission::BudgetRead)]
    public function range(string $eventId): JsonResponse
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse($this->budgetSerialiser->range($event));
    }

    /** Safe in effect though not by method (RFC 9110 §9.2.1): the changes are a list in the body, and nothing is written. */
    #[Route('/api/events/{eventId}/budget/what-if', name: 'budget_what_if', methods: ['POST'])]
    #[InEvent(Permission::BudgetRead)]
    public function whatIf(Request $request, string $eventId): JsonResponse
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');
        $facts = $this->quantityResolver->factsFor($event);
        $changes = $this->whatIfRules->changes(Input::body($request, WhatIfRules::sent()), $facts);

        return new JsonResponse($this->budgetSerialiser->whatIf($event, $facts, $changes));
    }

    /** Every ceiling at once, as the form saves them (sc-90): `whole`, and `categories` by sc-82's nine; an empty or missing field has none. Answers the budget as GET does. */
    #[Route('/api/events/{eventId}/budget/ceiling', name: 'budget_ceiling', methods: ['PUT'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function ceiling(Request $request, string $eventId): JsonResponse
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');
        $user = $this->security->getUser();
        $this->ceilingEditor->set($event, Input::body($request, CeilingRules::sent()), $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in'));

        return new JsonResponse($this->budgetSerialiser->range($event));
    }
}
