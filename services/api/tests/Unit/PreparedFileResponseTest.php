<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Organisation\Export\PreparedFiles;
use App\Storage\ObjectStore;
use AsyncAws\S3\S3Client;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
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
        $limits = [];
        /** @var iterable<string> $chunks */
        $chunks = (static function () use (&$limits): iterable {
            foreach (['first ', 'second ', 'last'] as $chunk) {
                $limits[] = \ini_get('max_execution_time');

                yield $chunk;
            }
        })();
        $files = new PreparedFiles(new ObjectStore(new S3Client(), 'private', 'public', ''), new MockClock(), new NullLogger());
        $response = $files->response($chunks, 'application/zip', 'Acme.zip', 'export.zip');

        self::assertSame('30', \ini_get('max_execution_time'), 'until it is sent, the request keeps its limit');

        \ob_start();
        $response->sendContent();

        self::assertSame('first second last', \ob_get_clean());
        self::assertSame(['0', '0', '0'], $limits);
    }
}
