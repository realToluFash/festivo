<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\Iter;
use Psl\Math;
use Psl\Str;

/** The paper a made PDF is laid out on (sc-3911): Letter where CLDR's paperSize data says so, A4 everywhere else. */
enum Paper: string
{
    case A4 = 'a4';
    case Letter = 'letter';

    /** CLDR supplementalData paperSize, type "US-Letter". */
    private const array LETTER_COUNTRIES = ['BZ', 'CA', 'CL', 'CO', 'CR', 'GT', 'MX', 'NI', 'PA', 'PH', 'PR', 'SV', 'US', 'VE'];

    public static function forCountry(string $countryCode): self
    {
        return Iter\contains(self::LETTER_COUNTRIES, Str\uppercase($countryCode)) ? self::Letter : self::A4;
    }

    /** The CSS `@page` size. */
    public function pageSize(): string
    {
        return match ($this) {
            self::A4 => 'A4',
            self::Letter => 'letter',
        };
    }

    /** @return array{float, float} the sheet's width and height upright, in millimetres */
    public function millimetres(): array
    {
        return match ($this) {
            self::A4 => [210.0, 297.0],
            self::Letter => [215.9, 279.4],
        };
    }

    /** A card's height: the page less a millimetre, so one table is one page and the fold sits at the sheet's half. */
    public function cardMillimetres(): float
    {
        return $this->millimetres()[1] - 1.0;
    }

    public function cardHeight(): string
    {
        return Math\round($this->cardMillimetres(), 1) . 'mm';
    }

    /** The middle of a card's half, where a table's name is centred. */
    public function faceMiddle(): string
    {
        return Math\round($this->cardMillimetres() / 4, 2) . 'mm';
    }
}
