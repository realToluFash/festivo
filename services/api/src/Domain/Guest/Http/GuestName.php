<?php

declare(strict_types=1);

namespace App\Domain\Guest\Http;

use App\Entity\Guest;
use Symfony\Contracts\Translation\TranslatorInterface;

/** An erased guest or companion reads Erased guest wherever the list, the details or check-in name them, on every client (sc-30193), from the moment they are marked and before the erasure has taken the name itself. */
final readonly class GuestName
{
    public function __construct(private TranslatorInterface $translator)
    {
    }

    public function of(Guest $person): ?string
    {
        return $person->isErased() ? $this->translator->trans('guest.erased_name') : $person->getFullName();
    }
}
