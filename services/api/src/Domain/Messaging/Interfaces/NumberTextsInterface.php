<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Texts a scope sends to a number outside the guest lists: told when that number texts STOP, and offered Twilio's report on an SID the outbox does not know (sc-14611). */
#[AutoconfigureTag(self::TAG)]
interface NumberTextsInterface
{
    public const string TAG = 'app.number_texts';

    /** The number asked, by SMS or WhatsApp, to stop every text through Soirely. */
    public function stopped(string $number): void;

    /** @return bool whether the report was its own */
    public function smsReported(string $sid, string $status): bool;
}
