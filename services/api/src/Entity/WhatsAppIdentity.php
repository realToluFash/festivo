<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** The WhatsApp ID Meta's receipts verified for a guest's number, in the Meta business portfolio that issued it (sc-206510). A trigger on guests removes it once no guest holds the number. Written by `WhatsAppIdentities` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'whatsapp_identities')]
#[ORM\UniqueConstraint(name: 'uniq_whatsapp_identity_number', columns: ['number', 'portfolio'])]
class WhatsAppIdentity
{
    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $portfolio;

    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 140)]
    private string $userId;

    #[ORM\Column(type: Types::STRING, length: 32)]
    private string $number;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $verifiedSentAt;

    public function __construct(string $portfolio, string $userId, string $number, DateTimeImmutable $verifiedSentAt)
    {
        $this->portfolio = $portfolio;
        $this->userId = $userId;
        $this->number = $number;
        $this->verifiedSentAt = $verifiedSentAt;
    }

    public function getPortfolio(): string
    {
        return $this->portfolio;
    }

    public function getUserId(): string
    {
        return $this->userId;
    }

    public function getNumber(): string
    {
        return $this->number;
    }

    public function getVerifiedSentAt(): DateTimeImmutable
    {
        return $this->verifiedSentAt;
    }
}
