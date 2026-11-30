<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PngMakerInterface;
use Psl\File;
use Psl\Filesystem;
use Psl\Shell;
use Throwable;

/** poppler's pdftoppm, already on the API image for the PDF checks: the first page at the dpi asked, in colour-free greys. */
final readonly class Pdftoppm implements PngMakerInterface
{
    public function make(string $pdf, int $dpi): string
    {
        $in = Filesystem\create_temporary_file(null, 'sheet');
        $out = $in . '-image';

        try {
            File\write($in, $pdf);
            Shell\execute('pdftoppm', ['-png', '-gray', '-r', (string) $dpi, '-f', '1', '-l', '1', '-singlefile', $in, $out]);

            return File\read($out . '.png');
        } catch (Throwable $failure) {
            throw new PdfNotMade('pdftoppm failed: ' . $failure::class, 0, $failure);
        } finally {
            foreach ([$in, $out . '.png'] as $file) {
                if (Filesystem\is_file($file)) {
                    Filesystem\delete_file($file);
                }
            }
        }
    }
}
