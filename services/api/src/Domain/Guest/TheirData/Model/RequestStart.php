<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData\Model;

/** Where a request starts (sc-30193): a guest's details, or the email address or mobile number the guest wrote from. */
final readonly class RequestStart
{
    private function __construct(
        public ?string $guestId,
        public ?string $email,
        public ?string $mobile,
    ) {
    }

    public static function guest(string $guestId): self
    {
        return new self($guestId, null, null);
    }

    public static function email(string $email): self
    {
        return new self(null, $email, null);
    }

    public static function mobile(string $mobile): self
    {
        return new self(null, null, $mobile);
    }
}
