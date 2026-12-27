<?php

declare(strict_types=1);

namespace App\Domain\Staff\Model;

/** One reviewed row of a batch (sc-209812): `job` and `shift` as the ids sent, read under the event's lock. */
final readonly class BatchPerson
{
    /** @param list<string> $sharedWith the roster entries the planner confirmed sharing the number with */
    public function __construct(
        public StaffDetails $details,
        public ?string $job,
        public ?string $shift,
        public bool $allowShared,
        public array $sharedWith,
    ) {
    }
}
