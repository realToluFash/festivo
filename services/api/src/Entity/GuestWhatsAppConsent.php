<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A guest's agreement to an organisation's WhatsApp on one number, kept by the number's keyed hash as an opt-out is (sc-3950): the words the guest agreed to, or the host who recorded it and how. Written by `WhatsAppConsents` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'guest_whatsapp_consents')]
#[ORM\Index(name: 'IDX_GUEST_WHATSAPP_CONSENTS_NUMBER', columns: ['organisation_id', 'number_hash', 'recorded_at'])]
class GuestWhatsAppConsent
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $numberHash;

    #[ORM\ManyToOne(targetEntity: Guest::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Guest $guest;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: WhatsAppConsentSource::class)]
    private WhatsAppConsentSource $source;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: WhatsAppConsentHow::class)]
    private ?WhatsAppConsentHow $how;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $recordedBy;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $recordedByName;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $label;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $line;

    #[ORM\Column(type: Types::STRING, length: 8, nullable: true)]
    private ?string $language;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $recordedAt;

    public function __construct(Uuid $id, Organisation $organisation, string $numberHash, ?Guest $guest, WhatsAppConsentSource $source, ?WhatsAppConsentHow $how, ?User $recordedBy, ?string $recordedByName, ?string $label, ?string $line, ?string $language, DateTimeImmutable $recordedAt)
    {
        $this->id = $id;
        $this->organisation = $organisation;
        $this->numberHash = $numberHash;
        $this->guest = $guest;
        $this->source = $source;
        $this->how = $how;
        $this->recordedBy = $recordedBy;
        $this->recordedByName = $recordedByName;
        $this->label = $label;
        $this->line = $line;
        $this->language = $language;
        $this->recordedAt = $recordedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getNumberHash(): string
    {
        return $this->numberHash;
    }

    public function getGuest(): ?Guest
    {
        return $this->guest;
    }

    public function getSource(): WhatsAppConsentSource
    {
        return $this->source;
    }

    public function getHow(): ?WhatsAppConsentHow
    {
        return $this->how;
    }

    public function getRecordedBy(): ?User
    {
        return $this->recordedBy;
    }

    public function getRecordedByName(): ?string
    {
        return $this->recordedByName;
    }

    public function getLabel(): ?string
    {
        return $this->label;
    }

    public function getLine(): ?string
    {
        return $this->line;
    }

    public function getLanguage(): ?string
    {
        return $this->language;
    }

    public function getRecordedAt(): DateTimeImmutable
    {
        return $this->recordedAt;
    }
}
