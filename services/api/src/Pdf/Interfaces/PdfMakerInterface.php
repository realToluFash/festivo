<?php

declare(strict_types=1);

namespace App\Pdf\Interfaces;

use App\Pdf\Deadline;
use App\Pdf\Exception\PdfNotMade;

/** Turns a whole HTML document into a tagged PDF (PDF/UA-1, ISO 14289-1): its headings and tables become the PDF's structure. */
interface PdfMakerInterface
{
    /** Seconds a request for a PDF has in all (sc-113608, sc-113648): under PHP's own 30, so a slow one ends in 503 and not a fatal 500. */
    public const float REQUEST_LIMIT = 25.0;

    /** Seconds a maker may take before the PDF is given up as not made: one of the request's is left for the work around it. */
    public const float PATIENCE = self::REQUEST_LIMIT - 1.0;

    /**
     * @param ?Deadline $deadline when the request gives the PDF up, if sooner than the maker's own patience
     *
     * @return string the PDF's bytes
     *
     * @throws PdfNotMade
     */
    public function make(string $html, ?Deadline $deadline = null): string;
}
