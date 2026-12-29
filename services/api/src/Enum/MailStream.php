<?php

declare(strict_types=1);

namespace App\Enum;

/** Which kind of email it is, so a complaint about a notice or an invitation never stops a sign-in code (sc-557). The values are the names of the SES configuration sets (docs/ops/mail-credentials.md). */
enum MailStream: string
{
    /** The header an email names its stream by. The SES transport takes it off. */
    public const string HEADER = 'X-Soirely-Stream';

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
