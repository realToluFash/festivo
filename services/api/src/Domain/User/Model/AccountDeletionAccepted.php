<?php

declare(strict_types=1);

namespace App\Domain\User\Model;

use App\Entity\User;

/** Dispatched in the transaction that accepts it, for what other scopes hold in the person's name. */
final readonly class AccountDeletionAccepted
{
    /** @param list<string> $emails those it proved, lower case: one it only typed may be a stranger's */
    public function __construct(
        public User $user,
        public array $emails,
    ) {
    }
}
