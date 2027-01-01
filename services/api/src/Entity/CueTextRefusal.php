<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** A cue link whose last code or texts the credits did not cover (sc-209954): what a fresh code would be priced by, and never the number refused. Written by `CueTextRefusals` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'cue_text_refusals')]
class CueTextRefusal
{
    #[ORM\Id]
    #[ORM\OneToOne(targetEntity: EventLink::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private EventLink $link;

    #[ORM\Column(type: Types::STRING, length: 2)]
    private string $countryCode;

    #[ORM\Column(type: Types::STRING, length: 8)]
    private string $locale;

    public function __construct(EventLink $link, string $countryCode, string $locale)
    {
        $this->link = $link;
        $this->countryCode = $countryCode;
        $this->locale = $locale;
    }

    public function getLink(): EventLink
    {
        return $this->link;
    }

    public function getCountryCode(): string
    {
        return $this->countryCode;
    }

    public function getLocale(): string
    {
        return $this->locale;
    }
}
