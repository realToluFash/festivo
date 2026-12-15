<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

use App\Enum\DeliveryNotSentReason;
use App\Enum\NotificationHold;
use App\Enum\PriceGap;
use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** One email delivery decided when a message goes: queued to the address, or recorded Not sent with why (sc-3942). */
final readonly class PlannedDelivery
{
    public function __construct(
        public Uuid $recipientId,
        public string $name,
        public ?string $address,
        public ?DeliveryNotSentReason $notSent,
        public ?DateTimeImmutable $notBefore = null,
        public ?NotificationHold $held = null,
    ) {
    }

    /** Queued, but the credits do not cover it yet (sc-3946): it goes in the order it was added once they return. */
    public function heldForCredits(): self
    {
        return new self($this->recipientId, $this->name, $this->address, $this->notSent, $this->notBefore, NotificationHold::Credits);
    }

    /** A text or WhatsApp message with no price to send it at (sc-148721, sc-149052): never queued, so nothing is held for it. */
    public function withoutPrice(PriceGap $gap): self
    {
        return new self($this->recipientId, $this->name, $this->address, $gap->notSent());
    }

    public function isQueued(): bool
    {
        return null === $this->notSent;
    }
}
