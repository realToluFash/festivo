<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Http\AfterResponse;
use App\Tests\Double\RecordingLogger;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psr\Log\LogLevel;

final class AfterResponseTest extends TestCase
{
    #[Test]
    public function workThatThrowsIsLoggedByItsClassAloneAndTheNextStillRuns(): void
    {
        $logger = new RecordingLogger();
        $afterResponse = new AfterResponse($logger);
        $ran = false;
        $afterResponse->defer(static fn () => throw new LogicException('for adaeze@example.com'));
        $afterResponse->defer(static function () use (&$ran): void {
            $ran = true;
        });

        $afterResponse->run();

        self::assertTrue($ran);
        self::assertSame([['level' => LogLevel::ERROR, 'message' => 'Work deferred past the response failed.']], $logger->records);
        self::assertSame([['exception' => LogicException::class]], $logger->contexts);
    }
}
