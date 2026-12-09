<?php

declare(strict_types=1);

namespace App\Repository;

/** What Enquiries is searched by (sc-42749): part of the client's name, or their whole phone as E.164, or their whole address lower-cased. */
final readonly class EnquirySearch
{
    public const int SHORTEST_TERM = 2;

    public function __construct(
        public string $name,
        public ?string $phone,
        public ?string $email,
    ) {
    }
}
