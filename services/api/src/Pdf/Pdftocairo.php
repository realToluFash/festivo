<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PngMakerInterface;
use Psl\Async;
use Psl\File;
use Psl\Filesystem;
use Psl\Regex;
use Psl\Shell;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Throwable;

/** poppler's pdftocairo, already on the API image for the PDF checks: every page at the dpi asked, in colour-free greys, each page drawn by its own run at once, so a Floor plan's nine parts take about as long as one page. Not pdftoppm, whose PNG encoding made the same pages three times slower and took the parts' .zip past 10 s on CI (sc-124567). */
final readonly class Pdftocairo implements PngMakerInterface
{
    /** @param non-empty-string $binary */
    public function __construct(
        private string $binary = 'pdftocairo',
    ) {
    }

    public function pages(string $pdf, int $dpi, Deadline $deadline): array
    {
        $in = Filesystem\create_temporary_file(null, 'sheet');
        $made = [];

        try {
            File\write($in, $pdf);
            $cancellation = $deadline->cancellation();
            $count = Str\to_int(Regex\first_match(Shell\execute('pdfinfo', [$in], cancellation: $cancellation), '~^Pages:\s+(\d+)$~m')[1] ?? '') ?? 0;
            if ($count < 1) {
                throw new PdfNotMade('pdfinfo found no pages');
            }
            $made = Vec\map(Vec\range(1, $count), static fn (int $page): string => $in . '-' . $page);
            $runs = Vec\map_with_key($made, fn (int $i, string $out): Async\Awaitable => Async\run(fn (): string => Shell\execute($this->binary, ['-png', '-gray', '-r', (string) $dpi, '-f', (string) ($i + 1), '-l', (string) ($i + 1), '-singlefile', $in, $out], cancellation: $cancellation)));
            // sc-144347: every run is awaited, so none is still drawing when the pages are deleted below; Async\all would leave the others running past the first failure.
            $failed = null;
            foreach ($runs as $run) {
                try {
                    $run->await();
                } catch (Throwable $failure) {
                    $failed ??= $failure;
                }
            }
            if (null !== $failed) {
                throw $failed;
            }

            return Vec\map($made, static fn (string $out): string => File\read(Type\non_empty_string()->assert($out . '.png')));
        } catch (Throwable $failure) {
            throw new PdfNotMade('pdftocairo failed: ' . $failure::class, 0, $failure);
        } finally {
            foreach ([$in, ...Vec\map($made, static fn (string $out): string => $out . '.png')] as $file) {
                if (Filesystem\is_file($file)) {
                    Filesystem\delete_file($file);
                }
            }
        }
    }
}
