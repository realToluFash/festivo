<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Domain\Enquiry\Model\EnquiryFields;
use App\Domain\Organisation\Regions;
use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\Phone\ParsedPhone;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Enum\EnquiryReach;
use App\Enum\EnquirySource;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Http\Exception\ApiException;
use App\Locale\Money;
use App\Locale\VisibleText;
use DateTimeImmutable;
use Psl\Str;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * @phpstan-type TypedEnquiry array{clientName: string, phoneNumber: ?string, phoneCountryCode: ?string, email: ?string, bestWay: ?EnquiryReach, eventType: ?EventType, date: ?string, guests: ?int, where: ?string, budgetAmount: ?string, budgetCurrency: ?string, foundVia: ?EnquirySource}
 */
final readonly class EnquiryRules
{
    public const int NAME_MOST = 100;
    public const int WHERE_MOST = 200;
    public const int NOTE_MOST = 5_000;
    public const int LOST_LINE_MOST = 200;
    public const int GUESTS_MOST = 100_000;

    private const int EMAIL_MOST = 254;

    public function __construct(
        private TranslatorInterface $translator,
        private PhoneNumberParser $phoneNumberParser,
    ) {
    }

    /**
     * Without `$dateChanged` a date gone by stays, so the enquiry still takes every other edit.
     *
     * @param TypedEnquiry $typed
     */
    public function check(array $typed, bool $dateChanged, DateTimeImmutable $today): EnquiryFields
    {
        $violations = [];

        $name = VisibleText::trim($typed['clientName']);

        if ('' === $name) {
            $violations['clientName'] = $this->violation('clientName', 'validation.enquiry_name_required');
        } elseif (VisibleText::tooLong($name, self::NAME_MOST)) {
            $violations['clientName'] = $this->violation('clientName', 'validation.enquiry_name_too_long');
        }

        $phone = null;
        $typedPhone = Str\trim($typed['phoneNumber'] ?? '');

        if ('' !== $typedPhone) {
            try {
                $phone = $this->phoneNumberParser->parse($typedPhone, $typed['phoneCountryCode'] ?? '', 'phoneNumber', 'phoneCountryCode', 'validation.vendor_phone_invalid');
            } catch (ApiException $refused) {
                foreach ($refused->violations as $violation) {
                    $violations[$violation['propertyPath']] = $violation;
                }
            }
        }

        $email = Str\trim($typed['email'] ?? '');

        if ('' !== $email && (Str\length($email) > self::EMAIL_MOST || !\filter_var(EmailAddressNormaliser::normalise($email), \FILTER_VALIDATE_EMAIL))) {
            $violations['email'] = $this->violation('email', 'validation.email_invalid');
        }

        if ('' === $typedPhone && '' === $email) {
            $violations['phoneNumber'] = $this->violation('phoneNumber', 'validation.enquiry_contact_required');
        }

        $date = null;
        $typedDate = Str\trim($typed['date'] ?? '');

        if ('' !== $typedDate) {
            $date = self::day($typedDate);

            if (null === $date) {
                $violations['date'] = $this->violation('date', 'validation.enquiry_date_invalid');
            } elseif ($dateChanged && $typedDate < $today->format('Y-m-d')) {
                $violations['date'] = $this->violation('date', 'validation.enquiry_date_passed');
            }
        }

        $guests = $typed['guests'];

        if (null !== $guests && ($guests < 1 || $guests > self::GUESTS_MOST)) {
            $violations['guests'] = $this->violation('guests', 'validation.enquiry_guests_invalid');
        }

        $where = VisibleText::trim($typed['where'] ?? '');

        if (VisibleText::tooLong($where, self::WHERE_MOST)) {
            $violations['where'] = $this->violation('where', 'validation.enquiry_where_too_long');
        }

        [$budgetMinor, $budgetCurrency, $budgetRefusal] = $this->budget(Str\trim($typed['budgetAmount'] ?? ''), Str\uppercase(Str\trim($typed['budgetCurrency'] ?? '')));

        if (null !== $budgetRefusal) {
            $violations[$budgetRefusal['propertyPath']] = $budgetRefusal;
        }

        if ([] !== $violations) {
            throw ApiException::validation(Vec\values($violations));
        }

        return new EnquiryFields(
            $name,
            $phone instanceof ParsedPhone ? $phone : null,
            '' === $email ? null : $email,
            $typed['bestWay'],
            $typed['eventType'],
            $date,
            $guests,
            '' === $where ? null : $where,
            $budgetMinor,
            $budgetCurrency,
            $typed['foundVia'],
        );
    }

    public function note(?string $typed, string $field): ?string
    {
        $text = VisibleText::trim($typed ?? '');

        if (VisibleText::tooLong($text, self::NOTE_MOST)) {
            throw ApiException::validation([$this->violation($field, 'validation.enquiry_note_too_long')]);
        }

        return '' === $text ? null : $text;
    }

    public function lostLine(?string $typed): ?string
    {
        $line = VisibleText::trim($typed ?? '');

        if (VisibleText::tooLong($line, self::LOST_LINE_MOST)) {
            throw ApiException::validation([$this->violation('line', 'validation.enquiry_lost_line_too_long')]);
        }

        return '' === $line ? null : $line;
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    public function violation(string $path, string $key, array $parameters = []): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, $parameters),
            'code' => ErrorCode::ValidationFailed->value,
        ];
    }

    /** @return array{0: ?int, 1: ?string, 2: ?array{propertyPath: string, message: string, code: string}} */
    private function budget(string $amount, string $currency): array
    {
        if ('' === $amount) {
            return [null, null, null];
        }

        if (!Regions::isCurrency($currency)) {
            return [null, null, $this->violation('budgetCurrency', 'validation.currency_invalid')];
        }

        $minor = Money::minorOf($amount, $currency);

        if (null === $minor) {
            return [null, null, Str\contains($amount, '.') && null !== Money::minorOf(Str\before($amount, '.') ?? $amount, $currency)
                ? $this->violation('budgetAmount', 'validation.enquiry_budget_decimals', ['currency' => $currency, 'count' => Money::minorDigits($currency)])
                : $this->violation('budgetAmount', 'validation.enquiry_budget_too_low')];
        }

        if ($minor <= 0) {
            return [null, null, $this->violation('budgetAmount', 'validation.enquiry_budget_too_low')];
        }

        return [$minor, $currency, null];
    }

    private static function day(string $typed): ?DateTimeImmutable
    {
        $day = DateTimeImmutable::createFromFormat('!Y-m-d', $typed);

        return false === $day || $day->format('Y-m-d') !== $typed ? null : $day;
    }
}
