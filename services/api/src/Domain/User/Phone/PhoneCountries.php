<?php

declare(strict_types=1);

namespace App\Domain\User\Phone;

use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberUtil;
use Psl\Str;
use Psl\Vec;

final readonly class PhoneCountries
{
    private function __construct()
    {
    }

    /** @return list<string> */
    public static function codes(string $listed): array
    {
        return Vec\filter(Vec\map(Str\split($listed, ','), static fn (string $code): string => Str\uppercase(Str\trim($code))), static fn (string $code): bool => '' !== $code);
    }

    public static function of(?string $number): ?string
    {
        if (null === $number) {
            return null;
        }

        $phones = PhoneNumberUtil::getInstance();

        try {
            $parsed = $phones->parse($number);
        } catch (NumberParseException) {
            return null;
        }

        $country = $phones->getRegionCodeForNumber($parsed);

        return null !== $country && '001' !== $country && $phones->isValidNumber($parsed) ? $country : null;
    }
}
