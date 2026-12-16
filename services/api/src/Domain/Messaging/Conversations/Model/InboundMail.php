<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations\Model;

use SensitiveParameter;

/** One inbound email as Soirely keeps it: never its attachments, only how many there were. */
final readonly class InboundMail
{
    public function __construct(
        #[SensitiveParameter]
        public string $token,
        public string $from,
        public string $body,
        public int $attachments,
        public ?string $providerId,
    ) {
    }
}
