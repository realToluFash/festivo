<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Entity\User;
use App\Enum\NotificationChannel;

/** Where the one message saying the account is gone would go: the verified primary address, or the number of an account with none. */
final readonly class DeletionContact
{
    public function __construct(
        private EmailSuppressions $emailSuppressions,
        private GuestSuppressions $guestSuppressions,
    ) {
    }

    /** @return array{channel: NotificationChannel, address: non-empty-string, masked: string}|null */
    public function of(User $user): ?array
    {
        $email = $user->getPrimaryEmailAddress();

        if (null !== $email) {
            $address = $email->getAddress();

            return !$email->isVerified() ? null : ['channel' => NotificationChannel::Email, 'address' => $address, 'masked' => ContactMask::email($address)];
        }

        $phone = $user->getPrimaryPhoneNumber();
        $number = $phone?->getNumber() ?? '';

        return '' === $number || true !== $phone?->isVerified() ? null : ['channel' => NotificationChannel::Sms, 'address' => $number, 'masked' => ContactMask::phone($number)];
    }

    /** @param array{channel: NotificationChannel, address: non-empty-string, masked: string}|null $contact */
    public function canTell(?array $contact): bool
    {
        return null !== $contact && !(NotificationChannel::Email === $contact['channel']
            ? $this->emailSuppressions->isSuppressed($contact['address'])
            : $this->guestSuppressions->hasStoppedEverywhere($contact['address']));
    }
}
