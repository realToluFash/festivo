<?php

declare(strict_types=1);

namespace App\AI\Reference;

use Symfony\Component\Uid\Uuid;

final readonly class ReadableGuest
{
    public function __construct(
        public Uuid $id,
        public Uuid $eventId,
        public string $fullName,
        public ?string $greetAs,
    ) {
    }
}
