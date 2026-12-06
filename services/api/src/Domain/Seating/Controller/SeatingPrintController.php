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
use Psl\File;
use Psl\Filesystem;
use Psl\Iter;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use ZipArchive;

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

    /** `paper` is a4 or letter and, left out, the usual size where the organisation is; the Floor plan alone is also an image (`format=png`, 300 dpi), drawn from the same PDF, and a .zip of one per page when it prints on several (sc-124567). */
    #[Route('/api/events/{eventId}/seating/print/{document}', name: 'seating_print', requirements: ['document' => 'table-lists|table-cards|floor-plan'], methods: ['POST'])]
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
            $t0 = \microtime(true);
            $html = $this->seatingPaper->html($event, $kind, $paper, $locale, $format);
            \error_log('HTML ' . \round(\microtime(true) - $t0, 2) . ' ' . \strlen($html));
            $t0 = \microtime(true);
            $pdf = $this->pdfMaker->make($html);
            \error_log('PDF ' . \round(\microtime(true) - $t0, 2));
            $t0 = \microtime(true);
            $images = 'png' === $format ? $this->pngMaker->pages($pdf, 300) : [];
            \error_log('PNG ' . \round(\microtime(true) - $t0, 2));
        } catch (PdfNotMade $failure) {
            throw new ApiException(ErrorCode::ServiceUnavailable, 'The PDF could not be made.', [], $failure);
        }

        [$made, $extension, $type] = match (true) {
            'pdf' === $format => [$pdf, 'pdf', 'application/pdf'],
            Iter\count($images) > 1 => [$this->zipped($event, $locale, $images), 'zip', 'application/zip'],
            default => [$images[0] ?? '', 'png', 'image/png'],
        };

        return new Response($made, Response::HTTP_OK, [
            'Content-Type' => $type,
            'Content-Disposition' => HeaderUtils::makeDisposition(HeaderUtils::DISPOSITION_ATTACHMENT, $this->seatingPaper->fileName($event, $kind, $locale, $extension), $kind->value . '.' . $extension),
            'Cache-Control' => 'no-store',
        ]);
    }

    /**
     * sc-124567: a Floor plan on several pages as "{event} – Floor plan.zip", one PNG per page named by what it shows.
     *
     * @param list<string> $images
     */
    private function zipped(Event $event, string $locale, array $images): string
    {
        $path = Filesystem\create_temporary_file(null, 'plan');
        $zip = new ZipArchive();

        try {
            if (true !== $zip->open($path, ZipArchive::OVERWRITE)) {
                throw new ApiException(ErrorCode::ServiceUnavailable, 'The PDF could not be made.');
            }
            foreach ($images as $at => $image) {
                $zip->addFromString($this->seatingPaper->pageFileName($event, $locale, $at + 1), $image);
            }
            $zip->close();

            return File\read($path);
        } finally {
            Filesystem\delete_file($path);
        }
    }
}
