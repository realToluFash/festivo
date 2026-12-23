<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Service\Summary\ServiceEnd;
use App\Domain\Service\Summary\Waits;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** sc-4029: the waits' middle, and the moment a service ended. */
final class ServiceWaitsTest extends TestCase
{
    #[Test]
    public function theMedianIsTheMiddleWaitOrTheMeanOfTheTwoMiddleOnes(): void
    {
        self::assertNull(Waits::median([]));
        self::assertSame(60.0, Waits::median([600.0, 60.0, 30.0]));
        self::assertSame(90.5, Waits::median([600.0, 121.0, 30.0, 60.0]));
        self::assertSame(600.0, Waits::longest([30.0, 600.0, 60.0]));
        self::assertNull(Waits::longest([]));
    }

    #[Test]
    public function serviceEndedAtTheEarlierOfEndServiceAndTheEventsOwnEnd(): void
    {
        $early = new DateTimeImmutable('2027-03-06T21:00:00Z');
        $late = new DateTimeImmutable('2027-03-06T23:00:00Z');

        self::assertSame($early, ServiceEnd::at($early, $late));
        self::assertSame($early, ServiceEnd::at($late, $early));
        self::assertSame($late, ServiceEnd::at(null, $late));
    }
}
