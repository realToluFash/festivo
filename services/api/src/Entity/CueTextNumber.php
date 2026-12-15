<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\GuestChannel;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use libphonenumber\PhoneNumberUtil;
use Psl\Str;
use Symfony\Component\Uid\Uuid;

/**
 * The number a cue link's holder asked to be texted at before each cue (sc-14611). Pending until its code is entered, then on, with the channel its code came by. A link has at most one of each: a new number waits beside the one on until its code is right. Used for these texts only, and erased when they stop.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'cue_text_numbers')]
#[ORM\UniqueConstraint(name: 'uniq_cue_text_number_on', columns: ['link_id'], options: ['where' => '(verified_at IS NOT NULL)'])]
#[ORM\UniqueConstraint(name: 'uniq_cue_text_number_pending', columns: ['link_id'], options: ['where' => '(verified_at IS NULL)'])]
class CueTextNumber implements TextableContact
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: EventLink::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private EventLink $link;

    /** E.164. */
    #[ORM\Column(type: Types::STRING, length: 32)]
    private string $number;

    #[ORM\Column(type: Types::STRING, length: 2)]
    private string $countryCode;

    /** The page's language when the code was asked for: the texts go in it. */
    #[ORM\Column(type: Types::STRING, length: 8)]
    private string $locale;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $codesByText = false;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $verifiedAt = null;

    /** Fixed when the code is entered: WhatsApp only when the code went by WhatsApp alone. */
    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: GuestChannel::class)]
    private ?GuestChannel $channel = null;

    public function __construct(EventLink $link, string $number, string $countryCode, string $locale)
    {
        $this->id = Uuid::v7();
        $this->link = $link;
        $this->number = $number;
        $this->countryCode = $countryCode;
        $this->locale = $locale;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getLink(): EventLink
    {
        return $this->link;
    }

    public function getNumber(): string
    {
        return $this->number;
    }

    public function getCountryCode(): string
    {
        return $this->countryCode;
    }

    public function getLocale(): string
    {
        return $this->locale;
    }

    public function isVerified(): bool
    {
        return null !== $this->verifiedAt;
    }

    public function getVerifiedAt(): ?DateTimeImmutable
    {
        return $this->verifiedAt;
    }

    public function setVerifiedAt(?DateTimeImmutable $verifiedAt): void
    {
        $this->verifiedAt = $verifiedAt;
    }

    public function getChannel(): ?GuestChannel
    {
        return $this->channel;
    }

    public function turnOn(GuestChannel $channel): void
    {
        $this->channel = $channel;
    }

    public function wantsCodesByText(): bool
    {
        return $this->codesByText;
    }

    public function chooseCodesByText(): void
    {
        $this->codesByText = true;
    }

    /** "+44 •••• 1234": the country's code and the last four digits, joined by no-break spaces so it never wraps. */
    public function masked(): string
    {
        return '+' . PhoneNumberUtil::getInstance()->getCountryCodeForRegion($this->countryCode) . "\u{00A0}••••\u{00A0}" . Str\slice($this->number, Str\length($this->number) - 4);
    }
}
