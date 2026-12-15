<?php

declare(strict_types=1);

namespace App\Domain\Guest\Model;

/** What a guest sends with Coming from their own page, as GuestRules accepted it: who fills the places (sc-3779), the guest's own needs (sc-3778), null to leave them as they are, each place left unnamed, Coming or Not coming (sc-48740), and a household's named guest's own toggle (sc-5223), null when not sent. */
final readonly class PageReply
{
    /**
     * @param list<CompanionChoice> $companions
     * @param list<PlaceChoice>     $unnamed
     */
    public function __construct(
        public array $companions,
        public ?GuestNeeds $needs,
        public array $unnamed = [],
        public ?bool $coming = null,
    ) {
    }
}
