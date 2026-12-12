<?php

declare(strict_types=1);

namespace App\Domain\Guest\Model;

/** One row of a spreadsheet import as GuestImportRules accepted it (sc-3781): its number in the file, the guest it makes, and the guest of the event it adds to instead, by id. */
final readonly class ImportedRow
{
    public function __construct(
        public int $row,
        public NewGuest $guest,
        public ?string $update,
    ) {
    }
}
