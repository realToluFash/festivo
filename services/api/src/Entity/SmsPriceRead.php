<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** The last answer Twilio's price list gave for a country (sc-148721). Written by `SmsPriceBook` alone. */
#[ORM\Entity]
#[ORM\Table(name: 'sms_price_reads')]
class SmsPriceRead
{
    /** ISO 3166-1 alpha-2. */
    #[ORM\Id]
    #[ORM\Column(type: Types::STRING, length: 2)]
    private string $country;

    /** Null when Twilio publishes no price for the country. */
    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $microDollars;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $readAt;

    public function __construct(string $country, ?int $microDollars, DateTimeImmutable $readAt)
    {
        $this->country = $country;
        $this->microDollars = $microDollars;
        $this->readAt = $readAt;
    }

    public function getCountry(): string
    {
        return $this->country;
    }

    public function getMicroDollars(): ?int
    {
        return $this->microDollars;
    }

    public function getReadAt(): DateTimeImmutable
    {
        return $this->readAt;
    }
}
