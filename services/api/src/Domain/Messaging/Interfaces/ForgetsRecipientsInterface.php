<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type whose deliveries go once the send is over, while its scheduled row stays (sc-207391). Not for one that reads its own deliveries to tell whether it has been sent. */
interface ForgetsRecipientsInterface
{
}
