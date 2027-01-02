<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Domain\User\EmailAddressNormaliser;
use App\Domain\User\Phone\PhoneNumberParser;
use App\Entity\Organisation;
use App\Repository\EnquirySearch;
use Psl\Str;

/** Reads what was typed into Enquiries' search on the server alone, so the web and the app cannot disagree on a match (sc-42749): a number with the organisation's country, as New enquiry reads Phone. */
final readonly class EnquirySearchReader
{
    public function __construct(
        private PhoneNumberParser $phoneNumberParser,
    ) {
    }

    public function read(Organisation $organisation, string $typed): ?EnquirySearch
    {
        $term = Str\trim($typed);

        if (Str\length($term) < EnquirySearch::SHORTEST_TERM) {
            return null;
        }

        return new EnquirySearch(
            $term,
            $this->phoneNumberParser->tryParse($term, $organisation->getCountryCode())?->number,
            Str\contains($term, '@') ? EmailAddressNormaliser::normalise($term) : null,
        );
    }
}
