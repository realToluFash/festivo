<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Organisation\Export\PreparedFiles;
use App\Storage\ObjectStore;
use AsyncAws\S3\S3Client;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\MockClock;

final class PreparedFileResponseTest extends TestCase
{
    private int $timeLimit;

    protected function setUp(): void
    {
        $this->timeLimit = (int) \ini_get('max_execution_time');
    }

    protected function tearDown(): void
    {
        \set_time_limit($this->timeLimit);
    }

    #[Test]
    public function aDownloadIsSentWholeWithoutTheRequestsTimeLimit(): void
    {
        \set_time_limit(30);
        $file = \tmpfile() ?: self::fail('no file');
        $whole = Str\repeat('0123456789', 5_000);
        \fwrite($file, $whole);
        \rewind($file);
        $limits = [];
        $files = new PreparedFiles(new ObjectStore(new S3Client(), 'private', 'public', ''), new MockClock(), new NullLogger());
        $response = $files->response($file, 'application/zip', 'Acme.zip', 'export.zip', static function () use (&$limits): void {
            $limits[] = \ini_get('max_execution_time');
        });

        self::assertSame('30', \ini_get('max_execution_time'), 'until it is sent, the request keeps its limit');
        self::assertSame('50000', $response->headers->get('Content-Length'));
        self::assertSame([], $limits, 'nothing is told before the file is sent');

        \ob_start();
        $response->sendContent();

        self::assertSame($whole, \ob_get_clean());
        self::assertSame(['0'], $limits);
    }
}
