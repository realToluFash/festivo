<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

/** When the provider ended a subscription, by its webhook. The subscription's own row moves on to Free and forgets it (sc-202823). */
#[ORM\Entity]
#[ORM\Table(name: 'subscription_ends')]
class SubscriptionEnd
{
    public function __construct(
        #[ORM\Id]
        #[ORM\Column(type: Types::STRING, length: 255)]
        private string $subscriptionRef,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $endedAt,
        /** The end of a period the customer had already chosen to stop at, rather than an immediate cancellation. */
        #[ORM\Column(type: Types::BOOLEAN)]
        private bool $scheduled,
    ) {
    }

    public function getSubscriptionRef(): string
    {
        return $this->subscriptionRef;
    }

    public function getEndedAt(): DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function isScheduled(): bool
    {
        return $this->scheduled;
    }
}
