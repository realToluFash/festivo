<?php

declare(strict_types=1);

namespace App\Domain\User\Model;

use App\Entity\User;

/** Dispatched in the transaction that accepts it, for what other scopes hold in the person's name. */
final readonly class AccountDeletionAccepted
{
    /**
     * Those it proved alone: one it only typed may be a stranger's.
     *
     * @param list<string> $emails  lower case
     * @param list<string> $numbers E.164
     */
    public function __construct(
        public User $user,
        public array $emails,
        public array $numbers,
    ) {
    }
}
