<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Organisation\Terms\Exception\TermsEffectiveDateMalformed;
use App\Domain\Organisation\Terms\TermsInForce;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class TermsInForceTest extends TestCase
{
    #[Test]
    public function emptyOrUnsetIsNotPublished(): void
    {
        self::assertFalse(new TermsInForce(null)->isPublished());
        self::assertFalse(new TermsInForce('')->isPublished());
    }

    #[Test]
    public function aDateIsTheEffectiveDate(): void
    {
        $terms = new TermsInForce('2027-01-15');

        self::assertTrue($terms->isPublished());
        self::assertSame('2027-01-15', $terms->effectiveOn?->format('Y-m-d'));
    }

    #[Test]
    #[DataProvider('notADate')]
    public function anythingElseRefusesToStart(string $value): void
    {
        $this->expectException(TermsEffectiveDateMalformed::class);

        new TermsInForce($value);
    }

    /** @return iterable<string, array{string}> */
    public static function notADate(): iterable
    {
        yield 'a word' => ['soon'];
        yield 'no such day' => ['2027-02-30'];
        yield 'day first' => ['15-01-2027'];
        yield 'with a time' => ['2027-01-15 09:00'];
    }
}
