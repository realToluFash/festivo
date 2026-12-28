<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use PHPUnit\Framework\Assert;
use Psl\Vec;

/** Holds an answer to the fixture a client's parsers are tested against. */
trait FitsClientFixture
{
    /** The same keys at every level, and the same type wherever both hold a value: an empty list or a null in the answer fits any. */
    private static function assertFits(mixed $fixture, mixed $answer, string $at): void
    {
        if (null === $answer || [] === $answer) {
            return;
        }

        if (\is_array($fixture) && \is_array($answer)) {
            if (\array_is_list($fixture)) {
                Assert::assertTrue(\array_is_list($answer), $at);
                self::assertFits($fixture[0] ?? null, $answer[0], $at . '[0]');

                return;
            }

            Assert::assertSame(Vec\keys($fixture), Vec\keys($answer), $at);

            foreach ($answer as $key => $value) {
                self::assertFits($fixture[$key], $value, $at . '.' . $key);
            }

            return;
        }

        Assert::assertSame(\get_debug_type($fixture), \get_debug_type($answer), $at);
    }
}
