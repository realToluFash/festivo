<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** The WhatsApp ID Meta's receipts verified for a cue link's number (sc-206843), erased with it. With no ID, only a message sent after `verifiedSentAt` can link one. Written by `CueWhatsAppIds` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'cue_text_whatsapp_ids')]
#[ORM\Index(name: 'idx_cue_text_whatsapp_id', columns: ['portfolio', 'user_id'])]
class CueTextWhatsAppId
{
    #[ORM\Id]
    #[ORM\ManyToOne(targetEntity: CueTextNumber::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private CueTextNumber $number;

    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $portfolio;

    #[ORM\Column(type: Types::STRING, length: 140, nullable: true)]
    private ?string $userId;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $verifiedSentAt;

    public function __construct(CueTextNumber $number, string $portfolio, ?string $userId, DateTimeImmutable $verifiedSentAt)
    {
        $this->number = $number;
        $this->portfolio = $portfolio;
        $this->userId = $userId;
        $this->verifiedSentAt = $verifiedSentAt;
    }

    public function getNumber(): CueTextNumber
    {
        return $this->number;
    }

    public function getPortfolio(): string
    {
        return $this->portfolio;
    }

    public function getUserId(): ?string
    {
        return $this->userId;
    }

    public function getVerifiedSentAt(): DateTimeImmutable
    {
        return $this->verifiedSentAt;
    }
}
