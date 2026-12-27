<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Texts a scope sends to a number outside the guest lists: told when that number texts STOP, and offered Twilio's report on an SID the outbox does not know (sc-14611). */
#[AutoconfigureTag(self::TAG)]
interface NumberTextsInterface
{
    public const string TAG = 'app.number_texts';

    /**
     * The number asked, by SMS or WhatsApp, to stop every text through Soirely.
     *
     * @param ?DateTimeImmutable $at when it asked, for a STOP applied later (sc-206510): what the number signed up for since then stands
     */
    public function stopped(string $number, ?DateTimeImmutable $at = null): void;

    /** @return bool whether the report was its own */
    public function smsReported(string $sid, string $status): bool;
}
