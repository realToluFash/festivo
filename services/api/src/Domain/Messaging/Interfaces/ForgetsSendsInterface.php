<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

/** A type whose deliveries go within 90 days of their outcome, and its scheduled row with the last of them, because that row's key and audience can name the member too (sc-207432). One that reads its own past sends must take their absence to mean "erased", as the guest replies summary does. */
interface ForgetsSendsInterface
{
}
