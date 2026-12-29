<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Listener;

use Symfony\Component\EventDispatcher\Attribute\AsEventListener;
use Symfony\Component\Mailer\Bridge\Postmark\Event\PostmarkDeliveryEvent;
use Symfony\Component\Mailer\Exception\TransportException;

/** Symfony's Postmark API transport reports an inactive recipient (406) only as this event, then returns as if it had sent: without the throw, the refusal is recorded Sent (sc-217356). */
#[AsEventListener]
final readonly class PostmarkRefusalListener
{
    public function __invoke(PostmarkDeliveryEvent $event): never
    {
        throw new TransportException($event->getMessage(), $event->getErrorCode());
    }
}
