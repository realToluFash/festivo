<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use Psl\File;
use Psl\Filesystem;
use Psl\Type;
use Psl\Vec;
use ZipArchive;

/**
 * An organisation's downloaded archive (sc-612), read back file by file.
 *
 * @phpstan-require-extends \App\Tests\ApiTestCase
 */
trait UnpacksArchives
{
    /** @return array<string, string> each file's contents by its name */
    private function unpacked(string $archive): array
    {
        $path = Filesystem\create_temporary_file(prefix: 'organisation-export-test-');

        try {
            File\write($path, $archive, File\WriteMode::Truncate);
            $zip = new ZipArchive();
            self::assertTrue($zip->open($path));
            $files = [];
            foreach (Vec\range(0, $zip->numFiles - 1) as $index) {
                $name = Type\string()->coerce($zip->getNameIndex($index));
                $files[$name] = Type\string()->coerce($zip->getFromIndex($index));
            }

            $zip->close();

            return $files;
        } finally {
            Filesystem\delete_file($path);
        }
    }
}
