<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A STOP from a WhatsApp ID no number is known for yet, as a keyed hash in its portfolio (sc-206510): applied and removed once a receipt names the number. Written by `WhatsAppIdentities` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'whatsapp_pending_stops')]
class WhatsAppPendingStop
{
    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $portfolio;

    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $userIdHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $stoppedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $answeredAt;

    public function __construct(string $portfolio, string $userIdHash, DateTimeImmutable $stoppedAt, ?DateTimeImmutable $answeredAt)
    {
        $this->portfolio = $portfolio;
        $this->userIdHash = $userIdHash;
        $this->stoppedAt = $stoppedAt;
        $this->answeredAt = $answeredAt;
    }

    public function getPortfolio(): string
    {
        return $this->portfolio;
    }

    public function getUserIdHash(): string
    {
        return $this->userIdHash;
    }

    public function getStoppedAt(): DateTimeImmutable
    {
        return $this->stoppedAt;
    }

    public function getAnsweredAt(): ?DateTimeImmutable
    {
        return $this->answeredAt;
    }
}
