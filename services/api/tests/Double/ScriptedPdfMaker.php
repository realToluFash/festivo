<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Pdf\Deadline;
use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PdfMakerInterface;

/** WeasyPrint unless a test takes it down, sends it through another maker, or hands back bytes of its own so a test that is not about the PDF never runs it; the HTML it was given is kept. */
class ScriptedPdfMaker implements PdfMakerInterface
{
    private bool $down = false;

    private ?string $bytes = null;

    private ?PdfMakerInterface $instead = null;

    public ?string $html = null;

    public float $seconds = 0.0;

    public function __construct(
        private readonly PdfMakerInterface $maker,
    ) {
    }

    public function takeDown(): void
    {
        $this->down = true;
    }

    public function answer(string $bytes): void
    {
        $this->bytes = $bytes;
    }

    public function real(): void
    {
        $this->bytes = null;
        $this->instead = null;
    }

    public function through(PdfMakerInterface $maker): void
    {
        $this->bytes = null;
        $this->instead = $maker;
    }

    public function make(string $html, ?Deadline $deadline = null): string
    {
        $this->html = $html;

        if ($this->down) {
            throw new PdfNotMade('taken down by the test');
        }

        $started = \microtime(true);

        try {
            return $this->bytes ?? ($this->instead ?? $this->maker)->make($html, $deadline);
        } finally {
            $this->seconds = \microtime(true) - $started;
        }
    }
}
