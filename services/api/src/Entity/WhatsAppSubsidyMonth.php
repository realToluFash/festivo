<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\ORM\Mapping as ORM;

// @mago-ignore analysis:unused-property WhatsAppSubsidy reads and writes this table through DBAL.
#[ORM\Entity]
#[ORM\Table(name: 'whatsapp_subsidy_months')]
class WhatsAppSubsidyMonth
{
    public function __construct(
        #[ORM\Id]
        #[ORM\Column(length: 7)]
        private string $month,
        #[ORM\Column]
        private bool $capReached = false,
    ) {
    }
}
