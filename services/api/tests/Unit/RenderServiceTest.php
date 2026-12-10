<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Pdf\RenderService;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Contracts\HttpClient\ResponseInterface;

final class RenderServiceTest extends TestCase
{
    #[Test]
    public function aPrintIsGivenUpAfterTwentyFourSecondsInAllNotOnlyAfterTwentyFourSilent(): void
    {
        $asked = [];
        $client = new MockHttpClient(static function (string $method, string $url, array $options) use (&$asked): ResponseInterface {
            $asked = $options;

            return new MockResponse('%PDF-1.7');
        });

        new RenderService($client, 'http://render:8000')->make('<html lang="en"><title>Table lists</title></html>');

        self::assertSame(24.0, $asked['max_duration'] ?? null);
        self::assertSame(24.0, $asked['timeout'] ?? null);
    }
}
