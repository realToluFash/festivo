<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Identity\Model;

/** Meta's business-scoped user ID, which names one person only within the business portfolio that issued it (sc-206510). */
final readonly class WhatsAppUserId
{
    public function __construct(
        public string $portfolio,
        public string $id,
    ) {
    }
}
