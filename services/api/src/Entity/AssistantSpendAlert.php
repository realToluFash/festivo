<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

// @mago-ignore analysis:unused-property SpendChecker writes this table through DBAL.
#[ORM\Entity]
#[ORM\Table(name: 'assistant_spend_alerts')]
class AssistantSpendAlert
{
    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: Types::DATE_IMMUTABLE)]
        private DateTimeImmutable $day,
    ) {
    }
}
