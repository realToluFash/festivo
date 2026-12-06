<?php

declare(strict_types=1);

namespace App\Domain\Seating\Controller;

use App\Domain\Seating\Print\PrintDocument;
use App\Domain\Seating\Print\SeatingPaper;
use App\Entity\Event;
use App\Enum\ErrorCode;
use App\Enum\Paper;
use App\Enum\Permission;
use App\Http\Access\Policy\InEvent;
use App\Http\Exception\ApiException;
use App\Locale\Listener\RequestLocaleListener;
use App\Locale\SupportedLocales;
use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PdfMakerInterface;
use App\Pdf\Interfaces\PngMakerInterface;
use App\Repository\EventRepository;
use Psl\Iter;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

/** The plan on paper (sc-4024): a PDF made from the plan as it is now. seating.read is enough, because printing changes nothing. */
final readonly class SeatingPrintController
{
    public function __construct(
        private EventRepository $eventRepository,
        private SeatingPaper $seatingPaper,
        private PdfMakerInterface $pdfMaker,
        private PngMakerInterface $pngMaker,
    ) {
    }

    /** `paper` is a4 or letter and, left out, the usual size where the organisation is; the Floor plan alone is also an image (`format=png`, 300 dpi), drawn from the same PDF. */
    #[Route('/api/events/{eventId}/seating/print/{document}', name: 'seating_print', requirements: ['document' => 'table-lists|table-cards|floor-plan|who-sits-where'], methods: ['POST'])]
    #[InEvent(Permission::SeatingRead)]
    public function print(Request $request, string $eventId, string $document): Response
    {
        $event = $this->eventRepository->find($eventId);

        if (!$event instanceof Event || !$this->seatingPaper->hasPlan($event)) {
            throw ApiException::notFound('access.not_found');
        }

        $paper = Paper::tryFrom($request->query->get('paper', Paper::forCountry($event->getOrganisation()->getCountryCode())->value))
            ?? throw ApiException::validation([['propertyPath' => 'paper', 'message' => 'seating_print.paper_unknown', 'code' => ErrorCode::ValidationFailed->value]]);
        $kind = PrintDocument::from($document);
        $format = $request->query->get('format', 'pdf');

        if (!Iter\contains(['pdf', 'png'], $format) || ('png' === $format && PrintDocument::FloorPlan !== $kind)) {
            throw ApiException::validation([['propertyPath' => 'format', 'message' => 'seating_print.format_unknown', 'code' => ErrorCode::ValidationFailed->value]]);
        }

        $locale = $request->attributes->get(RequestLocaleListener::ATTRIBUTE);
        $locale = \is_string($locale) ? $locale : SupportedLocales::DEFAULT;

        try {
            $pdf = $this->pdfMaker->make($this->seatingPaper->html($event, $kind, $paper, $locale, $format));
            $made = 'png' === $format ? $this->pngMaker->make($pdf, 300) : $pdf;
        } catch (PdfNotMade $failure) {
            throw new ApiException(ErrorCode::ServiceUnavailable, 'The PDF could not be made.', [], $failure);
        }

        return new Response($made, Response::HTTP_OK, [
            'Content-Type' => 'png' === $format ? 'image/png' : 'application/pdf',
            'Content-Disposition' => HeaderUtils::makeDisposition(HeaderUtils::DISPOSITION_ATTACHMENT, $this->seatingPaper->fileName($event, $kind, $locale, $format), $kind->value . '.' . $format),
            'Cache-Control' => 'no-store',
        ]);
    }
}
