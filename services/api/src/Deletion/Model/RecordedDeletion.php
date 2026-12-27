<?php

declare(strict_types=1);

namespace App\Deletion\Model;

use App\Enum\RecordedDeletionKind;
use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

final readonly class RecordedDeletion
{
    /** @param non-empty-list<string> $subjectIds */
    public function __construct(
        public RecordedDeletionKind $kind,
        public array $subjectIds,
        public DateTimeImmutable $happenedAt,
        public bool $putBack,
        public ?Uuid $deletedBy,
        public ?Uuid $removalId,
    ) {
    }
}
