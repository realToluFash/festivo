<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Print\InstrumentSans;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** Which characters the Floor plan sets in Instrument Sans, and which whole in Noto (sc-5032). */
final class InstrumentSansTest extends TestCase
{
    #[Test]
    public function aLetterWithAToneMarkTheFontLacksIsSetWholeInNoto(): void
    {
        self::assertSame(
            '<span class="noto">Ọ̀</span>r<span class="noto">ẹ́</span> àti <span class="noto">ẹ</span>bí, Àdùnní',
            InstrumentSans::html('Ọ̀rẹ́ àti ẹbí, Àdùnní'),
        );
    }

    #[Test]
    public function aDecomposedLetterTheFontHasStaysInIt(): void
    {
        self::assertSame('Adùnní', InstrumentSans::html("Adu\u{300}nni\u{301}"));
    }

    #[Test]
    public function aRunOfMissingCharactersIsOneSpanAndTheTextIsEscaped(): void
    {
        self::assertSame('Table <span class="noto">李娜</span> &amp; &lt;b&gt;', InstrumentSans::html('Table 李娜 & <b>'));
    }

    #[Test]
    public function aLetterWithItsMarksIsMeasuredOnce(): void
    {
        self::assertEqualsWithDelta(0.75 * 12, InstrumentSans::width("e\u{323}\u{301}", 12.0), 1e-9);
        self::assertEqualsWithDelta(0.571 * 12, InstrumentSans::width("e\u{301}", 12.0), 1e-9);
    }

    #[Test]
    public function aLineAt500IsMeasuredInMediumWithALetterTheFontLacksAtNotosOwnWidth(): void
    {
        self::assertEqualsWithDelta(0.197 * 12, InstrumentSans::medium(' ', 12.0), 1e-9, 'wider than its 0.193 at 600');
        self::assertEqualsWithDelta(0.572 * 12, InstrumentSans::medium("e\u{323}\u{301}", 12.0), 1e-9);
        self::assertEqualsWithDelta(0.75 * 12, InstrumentSans::medium('ǹ', 12.0), 1e-9);
    }

    #[Test]
    public function aLineAt700IsWiderThanSemiBoldExceptInEastAsianLettersWhereHangulIsNarrowerThanAnEm(): void
    {
        self::assertEqualsWithDelta(0.571 * 1.04 * 72, InstrumentSans::bold('e', 72.0), 1e-9);
        self::assertEqualsWithDelta(72.0, InstrumentSans::bold('新', 72.0), 1e-9);
        self::assertEqualsWithDelta(0.92 * 72, InstrumentSans::bold('신', 72.0), 1e-9);
        self::assertEqualsWithDelta(72.0, InstrumentSans::bold('㈜', 72.0), 1e-9, 'a bracketed Hangul letter is a whole em');
        self::assertEqualsWithDelta(1.04 * 72, InstrumentSans::bold('🎉', 72.0), 1e-9);
    }

    #[Test]
    public function aLineAt400IsMeasuredInRegular(): void
    {
        self::assertEqualsWithDelta(0.2 * 12, InstrumentSans::regular(' ', 12.0), 1e-9, 'wider than its 0.197 at 500');
    }
}
