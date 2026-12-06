<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PngMakerInterface;
use Psl\File;
use Psl\Filesystem;
use Psl\Shell;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Throwable;

/** poppler's pdftoppm, already on the API image for the PDF checks: every page at the dpi asked, in colour-free greys. */
final readonly class Pdftoppm implements PngMakerInterface
{
    public function pages(string $pdf, int $dpi): array
    {
        $in = Filesystem\create_temporary_file(null, 'sheet');
        $out = $in . '-image';
        $made = [];

        try {
            File\write($in, $pdf);
            Shell\execute('pdftoppm', ['-png', '-gray', '-r', (string) $dpi, $in, $out]);
            $made = Vec\sort(Vec\filter(Filesystem\read_directory(Filesystem\get_directory($in)), static fn (string $file): bool => Str\starts_with($file, $out . '-') && Str\ends_with($file, '.png')));

            return Vec\map($made, static fn (string $file): string => File\read(Type\non_empty_string()->assert($file)));
        } catch (Throwable $failure) {
            throw new PdfNotMade('pdftoppm failed: ' . $failure::class, 0, $failure);
        } finally {
            foreach ([$in, ...$made] as $file) {
                if (Filesystem\is_file($file)) {
                    Filesystem\delete_file($file);
                }
            }
        }
    }
}
