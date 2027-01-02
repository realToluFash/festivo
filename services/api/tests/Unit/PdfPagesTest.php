<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\Assistant\FloorPlan\PdfPages;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Iter;
use Psl\Str\Byte;

/** The pages a floor plan's PDF has now, not every page object its file ever held (sc-3996). */
final class PdfPagesTest extends TestCase
{
    private const string PAGE = '<< /Type /Page /Parent 2 0 R >>';

    private const string TRAILER = "trailer << /Root 1 0 R >>\n";

    private const string ONE_PAGE = "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj 2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj 3 0 obj " . self::PAGE . ' endobj ' . self::TRAILER;

    #[Test]
    #[DataProvider('files')]
    public function itCountsThePagesTheFileHasNow(string $pdf, int $pages): void
    {
        self::assertSame($pages, PdfPages::count($pdf));
    }

    /** @return iterable<string, array{string, int}> */
    public static function files(): iterable
    {
        yield 'one page' => [self::ONE_PAGE, 1];
        yield 'its page marked up and saved' => [self::ONE_PAGE . '3 0 obj << /Type /Page /Parent 2 0 R /Annots [4 0 R] >> endobj ' . self::TRAILER, 1];
        yield 'its page replaced by another' => [self::ONE_PAGE . '2 0 obj << /Type /Pages /Kids [5 0 R] /Count 1 >> endobj 5 0 obj ' . self::PAGE . ' endobj ' . self::TRAILER, 1];
        yield 'a page added' => [self::ONE_PAGE . '2 0 obj << /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >> endobj 5 0 obj ' . self::PAGE . ' endobj ' . self::TRAILER, 2];
        yield 'its page marked up in an object stream' => [self::ONE_PAGE . self::packed([3 => self::PAGE]) . self::TRAILER, 1];
        yield 'two pages in an object stream, with no catalogue' => ["%PDF-1.7\n" . self::packed([5 => self::PAGE, 6 => self::PAGE]), 2];
        yield 'encrypted' => [self::ONE_PAGE . 'trailer << /Encrypt 9 0 R >>', 0];
        yield 'no page at all' => ["%PDF-1.4\n", 0];
    }

    /** @param array<int, string> $objects */
    private static function packed(array $objects): string
    {
        $pairs = '';
        $bodies = '';

        foreach ($objects as $number => $body) {
            $pairs .= $number . ' ' . Byte\length($bodies) . ' ';
            $bodies .= $body . ' ';
        }

        return '9 0 obj << /Type /ObjStm /N ' . Iter\count($objects) . ' /First ' . Byte\length($pairs) . " >> stream\r\n" . (string) \gzcompress($pairs . $bodies) . "\nendstream endobj ";
    }
}
