<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use DateTimeImmutable;

/** The agreement to an organisation's WhatsApp in force on a guest's number (sc-3950). */
final readonly class WhatsAppAgreement
{
    public function __construct(
        public DateTimeImmutable $at,
        public WhatsAppConsentSource $source,
        public ?WhatsAppConsentHow $how,
        public ?string $recordedBy,
    ) {
    }
}
