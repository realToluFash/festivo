<?php

declare(strict_types=1);

namespace App\Enum;

/** What support does to a billing account's credits (sc-147455). */
enum CreditCorrectionKind: string
{
    /** Goodwill, or to put a mistake right: the customer reads it as added by Soirely support. */
    case Grant = 'grant';
    /** Against one channel's use on one day, for messages that failed through Soirely's fault. */
    case CreditBack = 'credit_back';

    public function ledgerKind(): CreditLedgerKind
    {
        return match ($this) {
            self::Grant => CreditLedgerKind::Granted,
            self::CreditBack => CreditLedgerKind::Refunded,
        };
    }
}
