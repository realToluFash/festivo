<?php

declare(strict_types=1);

namespace App\Domain\Budget\Controller;

use App\Domain\Budget\Http\ShareLinksSerialiser;
use App\Domain\Budget\Share\ShareLinkEditor;
use App\Domain\Budget\Share\ShareLinkRules;
use App\Entity\BudgetShareLink;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\PlanFeature;
use App\Http\Access\InThisEvent;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventRepository;
use Symfony\Bundle\SecurityBundle\Security;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** An event's budget share links (sc-94): budget.manage lists, makes and revokes them, since a link hands the figures to somebody outside the organisation (decided 6 Nov). */
final readonly class ShareLinksController
{
    public function __construct(
        private Security $security,
        private EventRepository $eventRepository,
        private ShareLinkEditor $shareLinkEditor,
        private ShareLinksSerialiser $shareLinksSerialiser,
    ) {
    }

    #[Route('/api/events/{eventId}/budget/share-links', name: 'budget_share_links', methods: ['GET'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function links(string $eventId): JsonResponse
    {
        return new JsonResponse($this->shareLinksSerialiser->sharing($this->event($eventId)));
    }

    /** Refused `validation_failed` on `scope`, `category`, `payerId`, `endsOn` or `passphrase`. The token is in this answer and nowhere else, ever. */
    #[Route('/api/events/{eventId}/budget/share-links', name: 'budget_share_links_create', methods: ['POST'])]
    #[InEvent(Permission::BudgetManage, feature: PlanFeature::Budget)]
    public function create(Request $request, string $eventId): JsonResponse
    {
        $issued = $this->shareLinkEditor->create($this->event($eventId), Input::body($request, ShareLinkRules::sent()), $this->user());

        return new JsonResponse(['link' => $this->shareLinksSerialiser->one($issued->link), 'token' => $issued->token], Response::HTTP_CREATED);
    }

    #[Route('/api/events/{eventId}/budget/share-links/{linkId}', name: 'budget_share_links_revoke', methods: ['DELETE'])]
    #[InEvent(Permission::BudgetManage)]
    public function revoke(#[InThisEvent('linkId')] BudgetShareLink $link): JsonResponse
    {
        $this->shareLinkEditor->revoke($link);

        return new JsonResponse(['link' => $this->shareLinksSerialiser->one($link)]);
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }

    private function user(): User
    {
        $user = $this->security->getUser();

        return $user instanceof User ? $user : throw new ApiException(ErrorCode::Unauthenticated, 'access.sign_in');
    }
}
