<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk\Model;

/** Who asked, as the email names them: a member by name, an invitee by the address the invitation went to. */
final readonly class AskedBy
{
    private function __construct(
        public string $name,
        public bool $invitee,
    ) {
    }

    public static function member(string $name): self
    {
        return new self($name, false);
    }

    public static function invitee(string $address): self
    {
        return new self($address, true);
    }
}
