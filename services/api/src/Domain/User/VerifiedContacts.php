<?php

declare(strict_types=1);

namespace App\Domain\User;

use App\Entity\EmailAddress;
use App\Entity\PhoneNumber;
use App\Entity\User;
use Psl\Vec;

/** The addresses and numbers an account proved. One it only typed may be a stranger's, so nothing outside the account is matched by it. */
final readonly class VerifiedContacts
{
    /** @return list<string> */
    public static function emailsOf(User $user): array
    {
        return Vec\map(
            Vec\filter($user->getEmailAddresses(), static fn (EmailAddress $email): bool => $email->isVerified()),
            static fn (EmailAddress $email): string => $email->getAddress(),
        );
    }

    /** @return list<string> */
    public static function numbersOf(User $user): array
    {
        return Vec\filter_nulls(Vec\map(
            Vec\filter($user->getPhoneNumbers(), static fn (PhoneNumber $phone): bool => $phone->isVerified()),
            static fn (PhoneNumber $phone): ?string => $phone->getNumber(),
        ));
    }
}
