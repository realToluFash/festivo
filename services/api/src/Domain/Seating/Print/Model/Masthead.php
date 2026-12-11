<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** A printed document's head and foot in one language: its title, the event's line, the as-of line and the file's name. */
final readonly class Masthead
{
    public function __construct(
        public string $title,
        public string $line,
        public string $made,
        public string $file,
    ) {
    }
}
