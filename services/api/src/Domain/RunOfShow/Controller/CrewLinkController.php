<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Controller;

use App\Domain\RunOfShow\Crew\CrewPage;
use App\Domain\RunOfShow\EventLinks;
use App\Entity\Event;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Repository\EventLinkRepository;
use App\Repository\EventRepository;
use DateTimeZone;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

/** The crew link in Schedule links (sc-212706): one for the event, replacing it, and Preview. Only those who manage the run of show have it. */
final readonly class CrewLinkController
{
    private const string KEY = '';

    public function __construct(
        private EventRepository $eventRepository,
        private EventLinks $eventLinks,
        private EventLinkRepository $eventLinkRepository,
        private CrewPage $crewPage,
    ) {
    }

    /** Each client puts its own address in front of `token`. */
    #[Route('/api/events/{eventId}/crew-link', name: 'crew_link_show', methods: ['GET'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function show(string $eventId): JsonResponse
    {
        return $this->answer($this->event($eventId));
    }

    #[Route('/api/events/{eventId}/crew-link/replace', name: 'crew_link_replace', methods: ['POST'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function replace(string $eventId): JsonResponse
    {
        $event = $this->event($eventId);
        $this->eventLinks->replace($event, LinkPurpose::Crew, self::KEY);

        return $this->answer($event);
    }

    /** Exactly what the crew link shows. */
    #[Route('/api/events/{eventId}/crew-link/preview', name: 'crew_link_preview', methods: ['GET'])]
    #[InEvent(Permission::RunOfShowManage)]
    public function preview(string $eventId): JsonResponse
    {
        return new JsonResponse($this->crewPage->of($this->link($this->event($eventId))));
    }

    private function answer(Event $event): JsonResponse
    {
        $replacedAt = $this->eventLinkRepository->findLastReplacedOn($event, LinkPurpose::Crew)[self::KEY] ?? null;

        return new JsonResponse([
            'token' => $this->eventLinks->tokenOf($this->link($event)),
            'replacedAt' => $replacedAt?->setTimezone(new DateTimeZone($event->getTimeZone()))->format(\DATE_ATOM),
        ]);
    }

    private function link(Event $event): EventLink
    {
        return $this->eventLinks->of($event, LinkPurpose::Crew, [self::KEY])[0] ?? throw ApiException::notFound('access.not_found');
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }
}
