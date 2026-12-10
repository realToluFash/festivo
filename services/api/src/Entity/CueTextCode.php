<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * One code sent for a cue link (sc-14611), kept when its number is erased: the link's caps count these, and the code is charged once from what it holds on each channel. Its id is the key it settles under, however it went. It keeps no number.
 */
#[ORM\Entity]
#[ORM\Table(name: 'cue_text_codes')]
#[ORM\Index(name: 'idx_cue_text_code_link', columns: ['link_id', 'sent_at'])]
#[ORM\Index(name: 'idx_cue_text_code_whatsapp', columns: ['whatsapp_message_id'])]
#[ORM\Index(name: 'idx_cue_text_code_sms', columns: ['sms_sid'])]
class CueTextCode
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: EventLink::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private EventLink $link;

    /** The number it went to, while that number is kept. */
    #[ORM\ManyToOne(targetEntity: CueTextNumber::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?CueTextNumber $number;

    #[ORM\Column(type: Types::STRING, length: 2)]
    private string $country;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $sentAt;

    #[ORM\Column(name: 'whatsapp_hold', type: 'uuid', nullable: true)]
    private ?Uuid $whatsAppHold = null;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $smsHold = null;

    #[ORM\Column(name: 'whatsapp_message_id', type: Types::STRING, length: 128, nullable: true)]
    private ?string $whatsAppMessageId = null;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $smsSid = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $smsSent = false;

    /** @var int<1, max>|null */
    #[ORM\Column(type: Types::SMALLINT, nullable: true)]
    private ?int $smsParts = null;

    #[ORM\Column(name: 'whatsapp_delivered_at', type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $whatsAppDeliveredAt = null;

    #[ORM\Column(name: 'whatsapp_failed', type: Types::BOOLEAN, options: ['default' => false])]
    private bool $whatsAppFailed = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $smsDeliveredAt = null;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $smsFailed = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $chargedAt = null;

    /** Its SMS could not go for credits after WhatsApp could not deliver it, so its number was erased: the page says so until the next step. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $creditsRefused = false;

    public function __construct(EventLink $link, CueTextNumber $number, string $country, DateTimeImmutable $sentAt)
    {
        $this->id = Uuid::v7();
        $this->link = $link;
        $this->number = $number;
        $this->country = $country;
        $this->sentAt = $sentAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getLink(): EventLink
    {
        return $this->link;
    }

    public function getNumber(): ?CueTextNumber
    {
        return $this->number;
    }

    public function getCountry(): string
    {
        return $this->country;
    }

    public function getSentAt(): DateTimeImmutable
    {
        return $this->sentAt;
    }

    public function getWhatsAppHold(): ?Uuid
    {
        return $this->whatsAppHold;
    }

    public function getSmsHold(): ?Uuid
    {
        return $this->smsHold;
    }

    public function heldOnWhatsApp(Uuid $hold): void
    {
        $this->whatsAppHold = $hold;
    }

    /** @param int<1, max> $parts */
    public function heldOnSms(Uuid $hold, int $parts): void
    {
        $this->smsHold = $hold;
        $this->smsParts = $parts;
    }

    /** @return int<1, max>|null */
    public function getSmsParts(): ?int
    {
        return $this->smsParts;
    }

    public function getWhatsAppMessageId(): ?string
    {
        return $this->whatsAppMessageId;
    }

    public function sentByWhatsApp(string $messageId): void
    {
        $this->whatsAppMessageId = $messageId;
    }

    public function getSmsSid(): ?string
    {
        return $this->smsSid;
    }

    /** Any SMS of it fixes the texts to SMS, delivered or not. */
    public function wentBySms(): bool
    {
        return $this->smsSent;
    }

    public function texted(?string $sid): void
    {
        $this->smsSent = true;
        $this->smsSid = $sid;
    }

    public function getWhatsAppDeliveredAt(): ?DateTimeImmutable
    {
        return $this->whatsAppDeliveredAt;
    }

    public function isWhatsAppFailed(): bool
    {
        return $this->whatsAppFailed;
    }

    public function whatsAppReported(bool $delivered, DateTimeImmutable $at): void
    {
        if ($delivered) {
            $this->whatsAppDeliveredAt ??= $at;
        } else {
            $this->whatsAppFailed = null === $this->whatsAppDeliveredAt;
        }
    }

    public function getSmsDeliveredAt(): ?DateTimeImmutable
    {
        return $this->smsDeliveredAt;
    }

    public function isSmsFailed(): bool
    {
        return $this->smsFailed;
    }

    public function smsReported(bool $delivered, DateTimeImmutable $at): void
    {
        if ($delivered) {
            $this->smsDeliveredAt ??= $at;
        } else {
            $this->smsFailed = null === $this->smsDeliveredAt;
        }
    }

    public function getChargedAt(): ?DateTimeImmutable
    {
        return $this->chargedAt;
    }

    public function charged(DateTimeImmutable $at): void
    {
        $this->chargedAt = $at;
        $this->whatsAppHold = null;
        $this->smsHold = null;
    }

    public function forgetNumber(): void
    {
        $this->number = null;
    }

    public function isCreditsRefused(): bool
    {
        return $this->creditsRefused;
    }

    public function refusedForCredits(bool $refused = true): void
    {
        $this->creditsRefused = $refused;
    }
}
