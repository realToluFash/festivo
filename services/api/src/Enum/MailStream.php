<?php

declare(strict_types=1);

namespace App\Enum;

/** Postmark's message streams, each with a suppression list of its own, so a complaint about a notice or an invitation never stops a sign-in code (sc-557). The values are the stream ids made on the Postmark server. */
enum MailStream: string
{
    case Account = 'account';
    case Notifications = 'notifications';
    case Guests = 'guests';

    public static function of(NotificationAudienceKind $recipient, bool $accountMail): self
    {
        return match (true) {
            $accountMail => self::Account,
            NotificationAudienceKind::Guest === $recipient => self::Guests,
            default => self::Notifications,
        };
    }
}
