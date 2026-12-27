<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberUtil;
use Psl\Str;

/** Enough of an address or a number for its owner to know it, and no more. */
final class ContactMask
{
    private const string HIDDEN = '•••';

    public static function email(string $address): string
    {
        return Str\slice($address, 0, 1) . self::HIDDEN . '@' . (Str\after_last($address, '@') ?? '');
    }

    /** @param string $number E.164 */
    public static function phone(string $number): string
    {
        try {
            $dialling = '+' . (PhoneNumberUtil::getInstance()->parse($number)->getCountryCode() ?? '');
        } catch (NumberParseException) {
            $dialling = self::HIDDEN;
        }

        return Str\join([$dialling, self::HIDDEN, self::HIDDEN, Str\slice($number, Str\length($number) - 4)], ' ');
    }
}
