<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\NotificationChannel;

/** A type whose message names the delivery it goes in, as WhatsApp answer buttons do (sc-46343, sc-187551): the worker renders it with that delivery's id. */
interface RendersForDeliveryInterface
{
    /** @param non-empty-list<array<string, mixed>> $payloads one per row collapsed into this message */
    public function renderForDelivery(NotificationChannel $channel, Recipient $recipient, array $payloads, string $deliveryId): RenderedNotification;
}
