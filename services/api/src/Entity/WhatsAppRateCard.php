<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One of Meta's WhatsApp rate cards (sc-149052). Never edited: a trigger refuses it. */
#[ORM\Entity]
#[ORM\Table(name: 'whatsapp_rate_cards')]
#[ORM\UniqueConstraint(name: 'uniq_whatsapp_rate_card_effective_on', columns: ['effective_on'])]
#[ORM\Index(name: 'idx_whatsapp_rate_card_applies_from', columns: ['applies_from'])]
class WhatsAppRateCard
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    /** The date Meta gives the card. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE)]
    private DateTimeImmutable $effectiveOn;

    /** 00:00 UTC on `effectiveOn`, or the load when that is later. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $appliesFrom;

    /** @var list<array{name: string, utility: int, marketing: int, countries: list<string>}> prices in micro-dollars per message */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $markets;

    #[ORM\Column(type: Types::TEXT)]
    private string $note;

    /** The member of staff who loaded it, as the audit trail names them. */
    #[ORM\Column(type: Types::TEXT)]
    private string $loadedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $loadedAt;

    /** @param list<array{name: string, utility: int, marketing: int, countries: list<string>}> $markets */
    public function __construct(
        DateTimeImmutable $effectiveOn,
        DateTimeImmutable $appliesFrom,
        array $markets,
        string $note,
        string $loadedBy,
        DateTimeImmutable $loadedAt,
    ) {
        $this->id = Uuid::v7();
        $this->effectiveOn = $effectiveOn;
        $this->appliesFrom = $appliesFrom;
        $this->markets = $markets;
        $this->note = $note;
        $this->loadedBy = $loadedBy;
        $this->loadedAt = $loadedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEffectiveOn(): DateTimeImmutable
    {
        return $this->effectiveOn;
    }

    public function getAppliesFrom(): DateTimeImmutable
    {
        return $this->appliesFrom;
    }

    /** @return list<array{name: string, utility: int, marketing: int, countries: list<string>}> */
    public function getMarkets(): array
    {
        return $this->markets;
    }

    public function getNote(): string
    {
        return $this->note;
    }

    public function getLoadedBy(): string
    {
        return $this->loadedBy;
    }

    public function getLoadedAt(): DateTimeImmutable
    {
        return $this->loadedAt;
    }
}
