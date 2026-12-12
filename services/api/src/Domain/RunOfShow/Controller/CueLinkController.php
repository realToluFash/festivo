<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Controller;

use App\Domain\RunOfShow\Cue\CueLinks;
use App\Domain\RunOfShow\Cue\CuePage;
use App\Domain\RunOfShow\Cue\OwnerName;
use App\Domain\RunOfShow\EventLinks;
use App\Entity\Event;
use App\Enum\LinkPurpose;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Http\Input;
use App\Repository\EventLinkRepository;
use App\Repository\EventRepository;
use DateTimeZone;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Routing\Attribute\Route;

/** Cue links on the Schedule page (sc-3896): a link for each owner, and replacing one. Offered to those offered Show on a screen, so only those who manage the run of show. */
final readonly class CueLinkController
{
    public function __construct(
        private EventRepository $eventRepository,
        private CueLinks $cueLinks,
        private EventLinks $eventLinks,
        private EventLinkRepository $eventLinkRepository,
        private CuePage $cuePage,
    ) {
    }

    /** Each client puts its own address in front of `token`. */
    #[Route('/api/events/{eventId}/cue-links', name: 'cue_links_list', methods: ['GET'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function list(string $eventId): JsonResponse
    {
        return $this->links($this->event($eventId));
    }

    /** `owner` is compared ignoring case and extra spaces; refused 404 for a name no item carries. */
    #[Route('/api/events/{eventId}/cue-links/replace', name: 'cue_links_replace', methods: ['POST'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function replace(Request $request, string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->cueLinks->replace($event, OwnerName::keyOf(Input::body($request, Type\shape(['owner' => Type\string()]))['owner']));

        return $this->links($event);
    }

    /** Preview as {owner}: exactly what their link shows; refused 404 for a name no item carries. */
    #[Route('/api/events/{eventId}/cue-links/preview', name: 'cue_links_preview', methods: ['POST'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function preview(Request $request, string $eventId): JsonResponse
    {
        $key = OwnerName::keyOf(Input::body($request, Type\shape(['owner' => Type\string()]))['owner']);

        foreach ($this->cueLinks->of($this->event($eventId)) as $owner) {
            if ($owner['link']->getKey() === $key) {
                return new JsonResponse($this->cuePage->of($owner['link'], preview: true));
            }
        }

        throw ApiException::notFound('access.not_found');
    }

    private function links(Event $event): JsonResponse
    {
        $zone = new DateTimeZone($event->getTimeZone());
        $replaced = $this->eventLinkRepository->findLastReplacedOn($event, LinkPurpose::Cues);

        return new JsonResponse(['links' => Vec\map(
            $this->cueLinks->of($event),
            fn (array $owner): array => [
                'owner' => $owner['name'],
                'token' => $this->eventLinks->tokenOf($owner['link']),
                'replacedAt' => isset($replaced[$owner['link']->getKey()]) ? $replaced[$owner['link']->getKey()]->setTimezone($zone)->format(\DATE_ATOM) : null,
            ],
        )]);
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }
}
