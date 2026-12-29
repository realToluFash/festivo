<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

use App\Enum\MailEventKind;

/** One report from the mail provider, with the delivery and organisation the email was tagged with. */
final readonly class MailEvent
{
    /** @param ?string $code the enhanced status code in the receiving server's reply (RFC 3463), "5.1.1" say */
    public function __construct(
        public MailEventKind $kind,
        public string $deliveryId,
        public ?string $organisationId,
        public string $address,
        public ?string $code = null,
    ) {
    }
}
