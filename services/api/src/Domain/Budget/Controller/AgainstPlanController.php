<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Http\AgainstPlanSerialiser;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/** Planned against committed and paid (sc-89): a view, never a record. Readable on every plan, as sc-84's budget read is; the plan decides only which figures it holds. */
final readonly class AgainstPlanController
{
    public function __construct(
        private EventRepository $eventRepository,
        private AgainstPlanSerialiser $againstPlanSerialiser,
    ) {
    }

    #[Route('/api/events/{eventId}/budget/against-plan', name: 'budget_against_plan', methods: ['GET'])]
    #[InEvent(Permission::BudgetRead)]
    public function read(string $eventId): JsonResponse
    {
        $event = $this->eventRepository->find($eventId) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse($this->againstPlanSerialiser->read($event));
    }
}
