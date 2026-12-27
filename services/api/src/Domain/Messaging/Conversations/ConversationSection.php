<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use DateTimeImmutable;

/** Where a conversation sits in Messages (sc-3976): Needs you, Scheduled, Done, or above them while a message to many is still going. */
enum ConversationSection: string
{
    case Sending = 'sending';
    case NeedsYou = 'needsYou';
    case Scheduled = 'scheduled';
    case Done = 'done';

    /** A guest or a sender waits while their latest words are unanswered and not marked done since; a stop or start keyword is never among them. */
    public static function ofPerson(?DateTimeImmutable $wroteAt, ?DateTimeImmutable $answeredAt, ?DateTimeImmutable $doneAt): self
    {
        if (null === $wroteAt) {
            return self::Done;
        }

        return self::isMarkedDone($wroteAt, $doneAt) || (null !== $answeredAt && $answeredAt >= $wroteAt) ? self::Done : self::NeedsYou;
    }

    public static function isMarkedDone(?DateTimeImmutable $wroteAt, ?DateTimeImmutable $doneAt): bool
    {
        return null !== $wroteAt && null !== $doneAt && $doneAt >= $wroteAt;
    }

    /** A message to many: Scheduled until it goes, above the sections while it counts down or goes out, in Needs you while anyone is in Not reached until it is marked done; an invitation, and one that ended without going, in Done. */
    public static function ofMessage(string $state, bool $sending, bool $invitation, int $notReached, bool $done): self
    {
        return match (true) {
            GuestMessageSerialiser::SCHEDULED === $state => self::Scheduled,
            GuestMessageSerialiser::COUNTDOWN === $state, $sending && GuestMessageSerialiser::SENT === $state && !$invitation => self::Sending,
            GuestMessageSerialiser::SENT !== $state, $invitation, $done => self::Done,
            default => $notReached > 0 ? self::NeedsYou : self::Done,
        };
    }
}
