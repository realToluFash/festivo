<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Model;

use DateTimeImmutable;

/** Message rates for every country (sc-149077). */
final readonly class MessageRateTable
{
    /**
     * @param int<1, max>                                                                                                      $providerMicroDollarsPerCredit the rule's divisor in the version in force
     * @param array<string, array<string, array{credits: ?int, changes: list<array{from: DateTimeImmutable, credits: ?int}>}>> $rates                         by country, then `sms`, `utility` or `marketing`
     * @param ?DateTimeImmutable                                                                                               $whatsAppRiseFrom              the earliest day a loaded card raises a WhatsApp rate a send would be charged
     */
    public function __construct(
        public int $providerMicroDollarsPerCredit,
        public array $rates,
        public ?DateTimeImmutable $whatsAppRiseFrom,
    ) {
    }
}
