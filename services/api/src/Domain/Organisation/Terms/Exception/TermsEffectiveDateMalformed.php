<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms\Exception;

use Psl\Str;
use RuntimeException;

final class TermsEffectiveDateMalformed extends RuntimeException
{
    public function __construct(string $value)
    {
        parent::__construct(Str\format(
            'TERMS_EFFECTIVE_DATE is "%s", which is not a date. Set it to the Terms\' effective date, YYYY-MM-DD such as 2027-01-15, or leave it empty while the Terms are not published.',
            $value,
        ));
    }
}
