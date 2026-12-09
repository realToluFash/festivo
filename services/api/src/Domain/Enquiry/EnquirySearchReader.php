<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Domain\User\EmailAddressNormaliser;
use App\Entity\Organisation;
use App\Repository\EnquirySearch;
use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberFormat;
use libphonenumber\PhoneNumberUtil;
use Psl\Regex;
use Psl\Str;

/** Reads what was typed into Enquiries' search on the server alone, so the web and the app cannot disagree on a match (sc-42749): a number with the organisation's country, as New enquiry reads Phone. */
final readonly class EnquirySearchReader
{
    public function read(Organisation $organisation, string $typed): ?EnquirySearch
    {
        $term = Str\trim($typed);

        if (Str\length($term) < EnquirySearch::SHORTEST_TERM) {
            return null;
        }

        return new EnquirySearch(
            $term,
            $this->phone($term, $organisation->getCountryCode()),
            Str\contains($term, '@') ? EmailAddressNormaliser::normalise($term) : null,
        );
    }

    /** A whole valid number only, so part of one or a name never matches by phone; letters are never read as a keypad's digits. */
    private function phone(string $term, string $countryCode): ?string
    {
        if (!Regex\matches($term, '/^[+(\d][\d\s().\/-]*$/')) {
            return null;
        }

        $util = PhoneNumberUtil::getInstance();

        try {
            $phone = $util->parse($term, Str\uppercase($countryCode));
        } catch (NumberParseException) {
            return null;
        }

        return $util->isValidNumber($phone) ? $util->format($phone, PhoneNumberFormat::E164) : null;
    }
}
