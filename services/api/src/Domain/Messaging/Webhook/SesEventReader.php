<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Webhook;

use App\Domain\Messaging\Model\MailEvent;
use App\Enum\MailEventKind;
use Psl\Iter;
use Psl\Regex;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Reads the events SES publishes to SNS about mail it was given. */
final readonly class SesEventReader
{
    /** The address is on a suppression list of SES's, the tenant's, the account's or SES's own, so SES never tried it. */
    private const array SUPPRESSED = ['OnTenantSuppressionList', 'OnAccountSuppressionList', 'Suppressed', 'EmailValidationSuppressed'];

    /** The other transient bounces say something of the message, not the mailbox, and an out-of-office reply means it arrived. */
    private const array MAILBOX_TROUBLE = ['General', 'MailboxFull'];

    /**
     * @param array<array-key, mixed> $event
     *
     * @return ?MailEvent null for an event that says nothing of a delivery Soirely could have made
     */
    public static function read(array $event): ?MailEvent
    {
        $said = Type\optional(Type\nullable(Type\string()));
        $type = Type\shape(['eventType' => Type\string()], true)->coerce($event)['eventType'];
        $mail = Type\shape(['mail' => Type\shape([
            'destination' => Type\vec(Type\string()),
            'tags' => Type\optional(Type\dict(Type\string(), Type\vec(Type\string()))),
        ], true)], true)->coerce($event)['mail'];
        $bounce = Type\shape(['bounce' => Type\optional(Type\shape([
            'bounceType' => Type\string(),
            'bounceSubType' => $said,
            'bouncedRecipients' => Type\optional(Type\vec(Type\shape(['status' => $said, 'diagnosticCode' => $said], true))),
        ], true))], true)->coerce($event)['bounce'] ?? null;
        $complaint = Type\shape(['complaint' => Type\optional(Type\shape([
            'complaintSubType' => $said,
            'complaintFeedbackType' => $said,
        ], true))], true)->coerce($event)['complaint'] ?? null;

        $delivery = $mail['tags']['delivery'][0] ?? null;
        // The address Soirely sent to: the one in a bounce can be where the mailbox forwards to.
        $address = $mail['destination'][0] ?? null;
        $kind = match ($type) {
            'Delivery' => MailEventKind::Delivered,
            'Bounce' => self::bounce($bounce['bounceType'] ?? '', $bounce['bounceSubType'] ?? ''),
            'Complaint' => self::complaint($complaint['complaintSubType'] ?? '', $complaint['complaintFeedbackType'] ?? ''),
            default => null,
        };

        if (null === $kind || null === $delivery || !Uuid::isValid($delivery) || null === $address) {
            return null;
        }

        $recipient = $bounce['bouncedRecipients'][0] ?? [];

        return new MailEvent($kind, $delivery, $mail['tags']['organisation'][0] ?? null, $address, self::code($recipient['status'] ?? null) ?? self::code($recipient['diagnosticCode'] ?? null));
    }

    private static function bounce(string $type, string $subType): ?MailEventKind
    {
        return match (true) {
            'Permanent' === $type => Iter\contains(self::SUPPRESSED, $subType) ? MailEventKind::Blocked : MailEventKind::HardBounce,
            'Transient' === $type && Iter\contains(self::MAILBOX_TROUBLE, $subType) => MailEventKind::SoftBounce,
            default => null,
        };
    }

    private static function complaint(string $subType, string $feedback): ?MailEventKind
    {
        return match (true) {
            Iter\contains(self::SUPPRESSED, $subType) => MailEventKind::Blocked,
            'not-spam' === $feedback => null,
            default => MailEventKind::Complaint,
        };
    }

    private static function code(?string $said): ?string
    {
        return null === $said ? null : Regex\first_match($said, '/\b[245]\.\d{1,3}\.\d{1,3}\b/')[0] ?? null;
    }
}
