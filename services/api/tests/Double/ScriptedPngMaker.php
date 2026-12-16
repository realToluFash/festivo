<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Pdf\Deadline;
use App\Pdf\Interfaces\PngMakerInterface;

/** pdftocairo unless a test sends the pages through another drawer, given the request's deadline or a sooner one of the test's. */
final class ScriptedPngMaker implements PngMakerInterface
{
    private ?PngMakerInterface $instead = null;

    private ?float $within = null;

    public function __construct(
        private readonly PngMakerInterface $maker,
    ) {
    }

    public function through(PngMakerInterface $maker, ?float $within = null): void
    {
        $this->instead = $maker;
        $this->within = $within;
    }

    public function pages(string $pdf, int $dpi, Deadline $deadline): array
    {
        return ($this->instead ?? $this->maker)->pages($pdf, $dpi, null === $this->within ? $deadline : $deadline->sooner(Deadline::in($this->within)));
    }
}
