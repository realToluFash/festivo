<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\Str;

enum RegistrationSource: string
{
    case MetaA = 'meta-a';
    case MetaB = 'meta-b';
    case MetaC = 'meta-c';
    case Meta = 'meta';
    case Referral = 'referral';
    case Email = 'email';
    case EmailCompanies = 'email-co';

    public static function fromInput(mixed $value): ?self
    {
        return \is_string($value) ? self::tryFrom(Str\lowercase($value)) : null;
    }
}
