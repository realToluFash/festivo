<?php

declare(strict_types=1);

namespace App\Pdf;

use App\Pdf\Exception\PdfNotMade;
use App\Pdf\Interfaces\PdfMakerInterface;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Symfony\Contracts\HttpClient\Exception\ExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

/** The render service (sc-5635, services/render): the fonts for every script and the PDF/UA-1 checks live there, so a document made through it is the one CI validates. */
final readonly class RenderService implements PdfMakerInterface
{
    public function __construct(
        private HttpClientInterface $httpClient,
        private string $renderUrl,
        private float $patience = self::PATIENCE,
    ) {
    }

    public function make(string $html, ?Deadline $deadline = null): string
    {
        $patience = Math\minva($this->patience, $deadline?->left() ?? $this->patience);
        if ($patience <= 0.0) {
            throw new PdfNotMade('the print ran out of time');
        }

        try {
            $response = $this->httpClient->request('POST', Str\trim_right($this->renderUrl, '/') . '/pdf', [
                'json' => ['html' => $html, 'title' => $this->title($html), 'lang' => $this->language($html)],
                'timeout' => $patience,
                'max_duration' => $patience,
            ]);

            return $response->getContent();
        } catch (ExceptionInterface $failure) {
            throw new PdfNotMade('the render service failed: ' . $failure::class, 0, $failure);
        }
    }

    private function title(string $html): string
    {
        $found = Regex\first_match($html, '~<title>(.*?)</title>~s', Type\shape([1 => Type\string()], true));

        return null === $found ? '' : \html_entity_decode($found[1], \ENT_QUOTES | \ENT_HTML5);
    }

    private function language(string $html): string
    {
        $found = Regex\first_match($html, '~<html[^>]*\blang="([A-Za-z0-9-]+)"~', Type\shape([1 => Type\string()], true));

        return $found[1] ?? '';
    }
}
