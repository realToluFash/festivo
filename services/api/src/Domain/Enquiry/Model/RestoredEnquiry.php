<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Model;

/** What restoring an event did to the enquiry it was made from (sc-161250): linked again, or left as a person moved it on. */
enum RestoredEnquiry
{
    case None;
    case Linked;
    case Lost;
    case OtherEvent;
    case Deleted;

    /** Support's console, in English only. */
    public function line(): ?string
    {
        return match ($this) {
            self::None => null,
            self::Linked => 'Its enquiry is Won again.',
            self::Lost => 'Its enquiry was not linked again: it is Lost.',
            self::OtherEvent => 'Its enquiry was not linked again: it became another event.',
            self::Deleted => 'Its enquiry was not linked again: it was deleted.',
        };
    }
}
