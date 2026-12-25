<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Model;

/** Who asked, as the email names them: a member by name, an invitee by the address the invitation went to. */
use App\Entity\User;

final readonly class AskedBy
{
    private function __construct(
        public string $name,
        public bool $invitee,
        public User $user,
    ) {
    }

    public static function member(User $user): self
    {
        return new self($user->getName(), false, $user);
    }

    public static function invitee(User $user, string $address): self
    {
        return new self($address, true, $user);
    }
}
