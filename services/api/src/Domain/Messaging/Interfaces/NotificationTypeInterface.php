<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Model\EventTimes;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationPriority;
use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;
use Symfony\Component\Uid\Uuid;

/** One entry of the registry (epic 36, §1). A class implementing this is registered; nothing else can be scheduled. */
#[AutoconfigureTag(self::TAG)]
interface NotificationTypeInterface
{
    public const string TAG = 'app.notification_type';

    /** Stored on every row, so never renamed once it has been sent. */
    public function name(): string;

    public function audienceKind(): NotificationAudienceKind;

    public function category(): NotificationCategory;

    public function priority(): NotificationPriority;

    /** @return non-empty-list<NotificationChannel> */
    public function channels(): array;

    public function eventRule(): NotificationEventRule;

    public function canBeSwitchedOff(): bool;

    /** After this it is recorded Not sent: too late, never sent late. Null when it is never too late. */
    public function tooLateAt(DateTimeImmutable $dueAt, ?EventTimes $event): ?DateTimeImmutable;

    /** Its send_by is the code's expiry: one that runs out is recorded Failed with "code expired" (sc-4332). */
    public function carriesCode(): bool;

    /** A newer one for the same person supersedes one of its type that has not gone (sc-4332). */
    public function supersedesEarlier(): bool;

    /** Still emailed to an address a hard bounce or complaint suppressed: security mail, which the person may need to get back in. */
    public function reachesSuppressed(): bool;

    /** A guest's message: an address the provider refuses up front is recorded Not sent, provider blocked, as a bounce would be, and never retried (sc-3942). */
    public function isGuestMessage(): bool;

    /**
     * Due rows sharing a key, for one person on one channel, go out as one message, and a push replaces the one shown under it. Null never collapses.
     *
     * @param array<string, mixed> $payload
     */
    public function collapseKey(array $payload): ?string;

    /**
     * @param array<string, mixed> $payload   asked again at send time; false records the row cancelled
     * @param ?Uuid                $recipient whose delivery it is, or null when the row is fanned out
     */
    public function isStillDue(array $payload, ?Uuid $recipient = null): bool;

    /**
     * @param array<string, mixed> $payload
     *
     * @return ?string the bell item its deliveries update while it is unread, which a push goes only while it is; null for one item per delivery
     */
    public function thread(array $payload): ?string;

    /** @param non-empty-list<array<string, mixed>> $payloads one per row collapsed into this message */
    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification;
}
