<?php

declare(strict_types=1);

namespace App\Pdf\Interfaces;

use App\Pdf\Deadline;
use App\Pdf\Exception\PdfNotMade;

/** Draws a made PDF's pages as PNGs, so an image holds exactly what the PDF does. */
interface PngMakerInterface
{
    /**
     * @param positive-int $dpi
     *
     * @return list<string> every page's PNG, in the PDF's order
     *
     * @throws PdfNotMade when a page cannot be drawn, or the deadline passes first: nothing it started is left running
     */
    public function pages(string $pdf, int $dpi, Deadline $deadline): array;
}
