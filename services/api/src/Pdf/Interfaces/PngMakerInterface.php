<?php

declare(strict_types=1);

namespace App\Pdf\Interfaces;

use App\Pdf\Exception\PdfNotMade;

/** Draws a made PDF's first page as a PNG, so an image holds exactly what the PDF does. */
interface PngMakerInterface
{
    /**
     * @param positive-int $dpi
     *
     * @return string the PNG's bytes
     *
     * @throws PdfNotMade
     */
    public function make(string $pdf, int $dpi): string;
}
