<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Symfony\Component\Uid\Uuid;

/** The propose call a change by the person's own request came from, and the interaction whose answer asked for it (sc-3985). */
final readonly class AcceptedProposal
{
    public function __construct(
        public string $callId,
        public Uuid $interactionId,
    ) {
    }
}
