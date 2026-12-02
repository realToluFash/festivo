<?php

declare(strict_types=1);

namespace App\Enum;

/** What the mail provider's webhook last said of a sent email. A later, milder report never replaces a worse one. */
enum MailProviderReport: string
{
    case Delivered = 'delivered';
    /** WhatsApp's read receipt (sc-110578). */
    case Read = 'read';
    case Bounced = 'bounced';
    case Complained = 'complained';

    public function outranks(?self $earlier): bool
    {
        return null === $earlier || $this->rank() > $earlier->rank();
    }

    /** Hard bounces and complaints: the address takes no more non-security mail. */
    public function suppresses(): bool
    {
        return self::Delivered !== $this && self::Read !== $this;
    }

    private function rank(): int
    {
        return match ($this) {
            self::Delivered => 0,
            self::Read => 1,
            self::Bounced => 2,
            self::Complained => 3,
        };
    }
}
