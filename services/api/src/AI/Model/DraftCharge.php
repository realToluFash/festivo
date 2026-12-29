<?php

declare(strict_types=1);

namespace App\AI\Model;

use Symfony\Component\Uid\Uuid;

/** What a delivered proposal was charged: the usage record, and the credits it took, 0 when an included draft paid for it. */
final readonly class DraftCharge
{
    public function __construct(
        public Uuid $recordId,
        public int $credits,
    ) {
    }
}
