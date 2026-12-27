<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A numberless STOP already acted on, as a keyed hash of its message (sc-206843): it may have erased the very link it was matched by, so Meta sending it again would look like a STOP from a stranger. Written by `WhatsAppIdentities` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'whatsapp_handled_stops')]
#[ORM\Index(name: 'idx_whatsapp_handled_stop_at', columns: ['handled_at'])]
class WhatsAppHandledStop
{
    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $messageHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $handledAt;

    public function __construct(string $messageHash, DateTimeImmutable $handledAt)
    {
        $this->messageHash = $messageHash;
        $this->handledAt = $handledAt;
    }

    public function getMessageHash(): string
    {
        return $this->messageHash;
    }

    public function getHandledAt(): DateTimeImmutable
    {
        return $this->handledAt;
    }
}
