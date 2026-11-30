<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PdfMakerInterface;
use Psl\Async\TimeoutCancellationToken;
use Psl\DateTime\Duration;
use Psl\Env;
use Psl\File;
use Psl\Filesystem;
use Psl\SecureRandom;
use Psl\Shell;
use Throwable;

/** WeasyPrint (sc-3911, decided in #4137): the binary sc-5821 puts on the API image's PATH, the document carrying everything it uses. */
final readonly class WeasyPrint implements PdfMakerInterface
{
    /** Seconds a run may take before it is given up as not made (sc-113648): the request has 25 in all (sc-113608), and one is left for the work around the run. */
    public const float PATIENCE = 24.0;

    /** @param non-empty-string $binary */
    public function __construct(
        private string $binary = 'weasyprint',
        private float $patience = self::PATIENCE,
    ) {
    }

    public function make(string $html): string
    {
        $run = Env\temp_dir() . '/sheet-' . SecureRandom\string(16);
        $in = $run . '/sheet.html';
        $out = $run . '/sheet.pdf';

        try {
            Filesystem\create_directory($run, 0o700);
            File\write($in, $html);
            Shell\execute(
                $this->binary,
                ['--pdf-variant', 'pdf/ua-1', '--encoding', 'utf-8', $in, $out],
                environment: ['TMPDIR' => $run],
                cancellation: new TimeoutCancellationToken(Duration::microseconds((int) ($this->patience * 1_000_000))),
            );

            return File\read($out);
        } catch (Throwable $failure) {
            throw new PdfNotMade('weasyprint failed: ' . $failure::class, 0, $failure);
        } finally {
            // A killed run cleans up nothing of its own, so everything it may write goes in one directory.
            if (Filesystem\is_directory($run)) {
                Filesystem\delete_directory($run, true);
            }
        }
    }
}
