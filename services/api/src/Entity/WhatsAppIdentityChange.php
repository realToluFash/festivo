<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A WhatsApp ID that stopped being a number's (sc-206510), so a receipt for a message sent before then links nothing: the IDs as keyed hashes, the number only while a guest holds it. Written by `WhatsAppIdentities` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'whatsapp_identity_changes')]
#[ORM\UniqueConstraint(name: 'uniq_whatsapp_identity_change_provider', columns: ['provider_id'])]
#[ORM\Index(name: 'idx_whatsapp_identity_change_previous', columns: ['portfolio', 'previous_hash'])]
#[ORM\Index(name: 'idx_whatsapp_identity_change_current', columns: ['portfolio', 'current_hash'])]
#[ORM\Index(name: 'idx_whatsapp_identity_change_number', columns: ['number', 'portfolio'])]
class WhatsAppIdentityChange
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $portfolio;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $previousHash;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $currentHash;

    #[ORM\Column(type: Types::STRING, length: 32, nullable: true)]
    private ?string $number;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $changedAt;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $providerId;

    public function __construct(Uuid $id, string $portfolio, ?string $previousHash, ?string $currentHash, ?string $number, DateTimeImmutable $changedAt, ?string $providerId)
    {
        $this->id = $id;
        $this->portfolio = $portfolio;
        $this->previousHash = $previousHash;
        $this->currentHash = $currentHash;
        $this->number = $number;
        $this->changedAt = $changedAt;
        $this->providerId = $providerId;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getPortfolio(): string
    {
        return $this->portfolio;
    }

    public function getPreviousHash(): ?string
    {
        return $this->previousHash;
    }

    public function getCurrentHash(): ?string
    {
        return $this->currentHash;
    }

    public function getNumber(): ?string
    {
        return $this->number;
    }

    public function getChangedAt(): DateTimeImmutable
    {
        return $this->changedAt;
    }

    public function getProviderId(): ?string
    {
        return $this->providerId;
    }
}
