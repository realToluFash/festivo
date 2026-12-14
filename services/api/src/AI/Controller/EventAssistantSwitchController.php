<?php

declare(strict_types=1);

namespace App\AI\Controller;

use App\AI\Interfaces\AssistantSwitchInterface;
use App\Enum\Permission;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Uid\Uuid;

/** The switch as an event's areas read it, for everyone who may ask about the event, an outside holder included; the organisation's own route answers members alone, and with more than this (sc-169463). */
final readonly class EventAssistantSwitchController
{
    public function __construct(
        private EventDirectoryInterface $eventDirectory,
        private AssistantSwitchInterface $assistantSwitch,
    ) {
    }

    #[Route('/api/assistant/events/{eventId}/switch', name: 'assistant_event_switch', methods: ['GET'])]
    #[InEvent(Permission::EventsRead)]
    public function show(string $eventId): JsonResponse
    {
        $organisation = $this->eventDirectory->organisationOf(Uuid::fromString($eventId)) ?? throw ApiException::notFound('access.not_found');

        return new JsonResponse(['on' => $this->assistantSwitch->isOn($organisation)]);
    }
}
