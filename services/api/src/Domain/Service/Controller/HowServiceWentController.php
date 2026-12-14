<?php

declare(strict_types=1);

namespace App\Domain\Service\Controller;

use App\Domain\Service\Summary\HowServiceWent;
use App\Domain\Service\Summary\ServiceEnd;
use App\Domain\Service\Summary\SummaryFiles;
use App\Entity\Event;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Locale\Listener\RequestLocaleListener;
use App\Locale\SupportedLocales;
use App\Repository\EventRepository;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The night's figures once service has ended (sc-4029), for whoever runs the service or reads the event's reports. Reading them changes nothing. */
#[InEvent(Permission::ServiceManage, orHolding: Permission::ReportsRead)]
final readonly class HowServiceWentController
{
    public function __construct(
        private EventRepository $eventRepository,
        private HowServiceWent $howServiceWent,
        private ServiceEnd $serviceEnd,
        private SummaryFiles $summaryFiles,
    ) {
    }

    #[Route('/api/events/{eventId}/service/how-it-went', name: 'service_how_it_went', methods: ['GET'])]
    public function read(string $eventId): JsonResponse
    {
        return new JsonResponse($this->howServiceWent->of($this->event($eventId)));
    }

    /** What the event's Overview says of it, null until service has ended: asked on every Overview, so never a refusal there. */
    #[Route('/api/events/{eventId}/service/ended', name: 'service_ended_line', methods: ['GET'])]
    public function ended(string $eventId): JsonResponse
    {
        return new JsonResponse(['ended' => $this->serviceEnd->line($this->event($eventId))]);
    }

    #[Route('/api/events/{eventId}/service/how-it-went/csv', name: 'service_how_it_went_csv', methods: ['GET'])]
    public function csv(Request $request, string $eventId): Response
    {
        $summary = $this->howServiceWent->of($this->event($eventId));
        $locale = $request->attributes->get(RequestLocaleListener::ATTRIBUTE);

        return new Response($this->summaryFiles->zip($summary, \is_string($locale) ? $locale : SupportedLocales::DEFAULT), Response::HTTP_OK, [
            'Content-Type' => 'application/zip',
            'Content-Disposition' => HeaderUtils::makeDisposition(HeaderUtils::DISPOSITION_ATTACHMENT, SummaryFiles::name($summary)),
            'Cache-Control' => 'no-store',
        ]);
    }

    private function event(string $id): Event
    {
        return $this->eventRepository->find($id) ?? throw ApiException::notFound('access.not_found');
    }
}
