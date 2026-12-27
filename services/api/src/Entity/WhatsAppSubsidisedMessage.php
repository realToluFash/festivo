<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

// @mago-ignore analysis:unused-property WhatsAppSubsidy reads and writes this table through DBAL.
#[ORM\Entity]
#[ORM\Table(name: 'whatsapp_subsidised_messages')]
#[ORM\Index(name: 'idx_whatsapp_subsidised_month', columns: ['month'])]
class WhatsAppSubsidisedMessage
{
    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: 'uuid')]
        private Uuid $deliveryId,
        #[ORM\Column(type: 'uuid')]
        private Uuid $organisationId,
        #[ORM\Column(length: 2)]
        private string $country,
        #[ORM\Column(length: 7)]
        private string $month,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $reservedAt,
        #[ORM\Column]
        private int $reservedMicroDollars,
        #[ORM\Column(nullable: true)]
        private ?int $costMicroDollars = null,
        #[ORM\Column(length: 20, nullable: true, enumType: WhatsAppCategory::class)]
        private ?WhatsAppCategory $billedCategory = null,
    ) {
    }
}
