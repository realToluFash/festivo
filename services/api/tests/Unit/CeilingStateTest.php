<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\CeilingState;
use BcMath\Number;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class CeilingStateTest extends TestCase
{
    /** @return iterable<string, array{int, int, int, CeilingState}> */
    public static function figures(): iterable
    {
        yield 'P £17,999.99 against £20,000 is Within' => [0, 1_799_999, 2_000_000, CeilingState::Within];
        yield 'P £18,000.00 is Close' => [0, 1_800_000, 2_000_000, CeilingState::Close];
        yield 'exactly at the ceiling is Close, not Over' => [2_000_000, 2_000_000, 2_000_000, CeilingState::Close];
        yield 'C £19,000 with P £20,000.01 is Over if all come' => [1_900_000, 2_000_001, 2_000_000, CeilingState::OverIfAllCome];
        yield 'C £20,000.01 is Over' => [2_000_001, 2_000_001, 2_000_000, CeilingState::Over];
        yield 'a 0 ceiling with nothing costed is Close' => [0, 0, 0, CeilingState::Close];
        yield 'a 0 ceiling with a potential amount is Over if all come' => [0, 1, 0, CeilingState::OverIfAllCome];
        yield 'a 0 ceiling with a confirmed amount is Over' => [1, 1, 0, CeilingState::Over];
        yield 'a ceiling above 0 with nothing costed is Within' => [0, 0, 400_000, CeilingState::Within];
    }

    #[Test]
    #[DataProvider('figures')]
    public function theFirstMatchInWhichStatesOrderWins(int $confirmed, int $potential, int $ceiling, CeilingState $state): void
    {
        self::assertSame($state, CeilingState::of(new Number($confirmed), new Number($potential), $ceiling));
    }
}
