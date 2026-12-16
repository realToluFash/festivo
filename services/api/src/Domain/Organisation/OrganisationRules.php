<?php

declare(strict_types=1);

namespace App\Domain\Organisation;

use App\Domain\Billing\Tax\CountryTable;
use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\TimeZone\AccountTimeZone;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\SupportedLocales;
use App\Locale\VisibleText;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The six fields, checked the same way when an organisation is founded and when it is edited. */
final readonly class OrganisationRules
{
    public const int NAME_MAXIMUM = 100;

    public function __construct(
        private TranslatorInterface $translator,
        private CountryTable $countryTable,
    ) {
    }

    /**
     * @param array{name: string, countryCode: string, currency: string, timezone: string, contactAddress: string, locale: string} $fields
     * @param ?string                                                                                                              $held   the organisation's currency on an edit, which may stay although no longer offered; null when founding, where a country with no money of its own starts with none
     *
     * @return array{name: string, countryCode: string, currency: string, timezone: string, contactAddress: string, locale: string}
     */
    public function check(array $fields, ?string $held = null): array
    {
        $checked = [
            'name' => Str\trim($fields['name']),
            'countryCode' => Str\uppercase(Str\trim($fields['countryCode'])),
            'currency' => Str\uppercase(Str\trim($fields['currency'])),
            'timezone' => Str\trim($fields['timezone']),
            'contactAddress' => EmailAddressNormaliser::normalise($fields['contactAddress']),
            'locale' => Str\trim($fields['locale']),
        ];

        $violations = [];

        if ('' === $checked['name']) {
            $violations[] = $this->violation('name', 'validation.organisation_name_required');
        } elseif (VisibleText::tooLong($checked['name'], self::NAME_MAXIMUM)) {
            $violations[] = $this->violation('name', 'validation.organisation_name_too_long', [
                '{length}' => (string) VisibleText::length($checked['name']),
                '{count}' => (string) self::NAME_MAXIMUM,
            ]);
        }

        if (!Regions::isCountry($checked['countryCode'])) {
            $violations[] = $this->violation('countryCode', 'validation.country_invalid');
        }

        $kept = null === $held ? '' === $checked['currency'] : '' !== $held && $checked['currency'] === $held;

        if (!$kept && !Regions::isCurrency($checked['currency'])) {
            $violations[] = $this->violation('currency', 'validation.currency_invalid');
        }

        $zone = AccountTimeZone::canonical($checked['timezone']);

        if (null === $zone) {
            $violations[] = $this->violation('timezone', 'validation.timezone_invalid');
        } else {
            $checked['timezone'] = $zone;
        }

        if ('' === $checked['contactAddress']) {
            $violations[] = $this->violation('contactAddress', 'validation.contact_address_required');
        } elseif (!\filter_var($checked['contactAddress'], \FILTER_VALIDATE_EMAIL)) {
            $violations[] = $this->violation('contactAddress', 'validation.contact_address_invalid');
        }

        if (SupportedLocales::supports($checked['locale'])) {
            $checked['locale'] = SupportedLocales::narrow($checked['locale']);
        } else {
            $violations[] = $this->violation('locale', 'validation.locale_invalid');
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        return $checked;
    }

    /**
     * The refusal of a country chosen for an organisation, null when it may be chosen: none is founded in or moved to a country whose countries.yaml row is not sold (sc-158854), and one already there keeps it.
     *
     * @return ?array{propertyPath: string, message: string, code: string}
     */
    public function notSold(string $countryCode, ?string $held = null): ?array
    {
        $country = Str\uppercase(Str\trim($countryCode));

        return !$this->countryTable->of($country)->sold && $country !== $held
            ? $this->violation('countryCode', 'validation.country_not_released')
            : null;
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return array{propertyPath: string, message: string, code: string}
     */
    private function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, $parameters),
            'code' => ErrorCode::ValidationFailed->value,
        ];
    }
}
