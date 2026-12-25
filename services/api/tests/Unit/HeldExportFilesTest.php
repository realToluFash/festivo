<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Repository\HeldExportFiles;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class HeldExportFilesTest extends TestCase
{
    private const string READY = '0199f000-0000-7000-8000-000000000001';

    private const string PREPARING = '0199f000-0000-7000-8000-000000000002';

    private const string GONE = '0199f000-0000-7000-8000-000000000003';

    /** @return iterable<string, array{string, bool}> */
    public static function keys(): iterable
    {
        yield 'a live download' => ['audit-exports/org/' . self::READY . '-2.csv', true];
        yield 'an earlier try of a ready export' => ['audit-exports/org/' . self::READY . '-1.csv', false];
        yield 'the latest try of an export still preparing' => ['audit-exports/org/' . self::PREPARING . '-2.csv', true];
        yield 'the try after it, which a restored row may be about to make' => ['audit-exports/org/' . self::PREPARING . '-3.csv', true];
        yield 'a try a later one took over from' => ['audit-exports/org/' . self::PREPARING . '-1.csv', false];
        yield 'a try numbered past nine, compared as a number' => ['audit-exports/org/' . self::PREPARING . '-10.csv', true];
        yield 'an export no row holds' => ['audit-exports/org/' . self::GONE . '-1.csv', false];
        yield 'a name no export writes' => ['audit-exports/stray', false];
    }

    #[Test]
    #[DataProvider('keys')]
    public function onlyALiveDownloadAndTheLatestTryAreHeld(string $key, bool $held): void
    {
        $files = HeldExportFiles::fromRows([
            ['id' => self::READY, 'status' => 'ready', 'attempts' => 2, 'file_key' => 'audit-exports/org/' . self::READY . '-2.csv'],
            ['id' => self::PREPARING, 'status' => 'preparing', 'attempts' => 2, 'file_key' => null],
        ]);

        self::assertSame($held, $files->holds($key));
    }
}
