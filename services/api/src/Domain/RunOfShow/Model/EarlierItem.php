<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Model;

use DateTimeImmutable;

/** An earlier event's item on the new event's clock. It has no owner name or note, which stay with the earlier event (GDPR Art. 5(1)(c)). */
final readonly class EarlierItem
{
    public function __construct(
        public string $id,
        public string $title,
        public DateTimeImmutable $startsAt,
        public ?int $lengthMinutes,
        public ?string $place,
        public ?string $ownerRole,
        public bool $fixedTime,
        public ?int $ranMinutes,
        /** The key of the reason it cannot come across; null when it can. */
        public ?string $leftOut,
    ) {
    }
}
