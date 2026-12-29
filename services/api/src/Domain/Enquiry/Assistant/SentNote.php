<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** One note as it went to the model: whole, with its contact details replaced. */
final readonly class SentNote
{
    public function __construct(
        public Uuid $id,
        public DateTimeImmutable $writtenAt,
        public string $text,
    ) {
    }
}
