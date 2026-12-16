<?php

declare(strict_types=1);

namespace App\Enum;

/** What a budget share link opens (sc-94): the whole budget, one category, or one payer's share. */
enum ShareScope: string
{
    case Whole = 'whole';
    case Category = 'category';
    case Payer = 'payer';
}
