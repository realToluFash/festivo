<?php

declare(strict_types=1);

namespace App\Enum;

/** Why a billing account's credits changed: each change is one ledger line of one of these (sc-3932). */
enum CreditLedgerKind: string
{
    case Bought = 'bought';
    /** A month of an organisation's plan began. */
    case Included = 'included';
    /** What a month's included credits left unused when it ended. */
    case Lapsed = 'lapsed';
    case Used = 'used';
    case Refunded = 'refunded';
    /** By support, or the balance an account held before the ledger. */
    case Granted = 'granted';
    /** Carried to or from another account as credits, never money: a closed account's balance, or a moving organisation's open month (sc-3944). */
    case Moved = 'moved';
}
