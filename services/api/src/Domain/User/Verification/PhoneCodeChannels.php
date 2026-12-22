<?php

declare(strict_types=1);

namespace App\Domain\User\Verification;

use App\Domain\User\Phone\ParsedPhone;
use App\Entity\TextableContact;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberUtil;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** Each country's channel order, in configuration (sc-750): WhatsApp first by default, SMS only where listed, and no SMS where the codes account's route is closed (sc-201615). */
final readonly class PhoneCodeChannels
{
    /** @var list<string> */
    private array $smsOnly;

    /** @var list<string> */
    private array $smsClosed;

    public function __construct(
        private bool $whatsAppEnabled,
        string $smsOnlyCountries,
        string $smsClosedCountries = '',
    ) {
        $this->smsOnly = self::codes($smsOnlyCountries);
        $this->smsClosed = self::codes($smsClosedCountries);
    }

    public function whatsAppFirst(?string $countryCode): bool
    {
        return $this->whatsAppEnabled && !Iter\contains($this->smsOnly, Str\uppercase($countryCode ?? ''));
    }

    /** By where the whole number is, since +1 alone is several countries. */
    public function textsOpen(string $number): bool
    {
        if ([] === $this->smsClosed) {
            return true;
        }

        $util = PhoneNumberUtil::getInstance();

        try {
            $country = $util->getRegionCodeForNumber($util->parse($number));
        } catch (NumberParseException) {
            return true;
        }

        return !Iter\contains($this->smsClosed, $country ?? '');
    }

    /** Why a first code cannot go to this number, or null when a channel is open. */
    public function firstCodeRefusal(ParsedPhone $phone): ?ApiException
    {
        return $this->whatsAppFirst($phone->countryCode) || $this->textsOpen($phone->number) ? null : self::undeliverable();
    }

    /** The same for the next code to a number already held, which stays on texts once they were chosen. */
    public function nextCodeRefusal(TextableContact $phone): ?ApiException
    {
        $byWhatsApp = !$phone->wantsCodesByText() && $this->whatsAppFirst($phone->getCountryCode());

        return $byWhatsApp || $this->textsOpen($phone->getNumber()) ? null : self::undeliverable();
    }

    public static function undeliverable(): ApiException
    {
        return new ApiException(ErrorCode::PhoneCodeUndeliverable, 'code.undeliverable');
    }

    /** @return list<string> */
    private static function codes(string $listed): array
    {
        return Vec\filter(Vec\map(Str\split($listed, ','), static fn (string $code): string => Str\uppercase(Str\trim($code))), static fn (string $code): bool => '' !== $code);
    }
}
