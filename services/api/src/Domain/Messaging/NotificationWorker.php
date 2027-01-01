<?php

declare(strict_types=1);

namespace App\Domain\Messaging;

use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\Interfaces\StopsReleasedInterface;
use App\Domain\Billing\Meter\Model\Hold;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\Interfaces\AudienceResolverInterface;
use App\Domain\Messaging\Interfaces\ChannelsByPayloadInterface;
use App\Domain\Messaging\Interfaces\ClosesForGuestsInterface;
use App\Domain\Messaging\Interfaces\EventRuleByPayloadInterface;
use App\Domain\Messaging\Interfaces\FollowsDeliveryInterface;
use App\Domain\Messaging\Interfaces\GuestChannelsInterface;
use App\Domain\Messaging\Interfaces\LapsesAfterQueuedInterface;
use App\Domain\Messaging\Interfaces\NotificationPreferencesInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\Interfaces\PaidTextInterface;
use App\Domain\Messaging\Interfaces\ReleasesDueInterface;
use App\Domain\Messaging\Interfaces\RendersForDeliveryInterface;
use App\Domain\Messaging\Interfaces\SetAsideBeforeInterface;
use App\Domain\Messaging\Interfaces\UsageLineInterface;
use App\Domain\Messaging\Interfaces\WhatsAppTemplateAtHandOverInterface;
use App\Domain\Messaging\Mail\EmailFailureReason;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\EventState;
use App\Domain\Messaging\Model\EventVerdict;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppSubsidy;
use App\Domain\Messaging\WhatsApp\WhatsAppTapNotice;
use App\Enum\DeliveryNotSentReason;
use App\Enum\EventStatus;
use App\Enum\GuestChannel;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationEventRule;
use App\Enum\NotificationHold;
use App\Enum\NotificationPriority;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\UsageLine;
use App\Repository\EventMuteRepository;
use Closure;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\PseudoRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** One row per claim: a batch would keep an urgent row waiting behind it. The lease commits before any provider is called. */
final class NotificationWorker implements StopsReleasedInterface
{
    public const int CHUNK = 250;

    public const string LEASE = 'PT60S';

    public const string HOLD_RECHECK = 'PT60S';

    public const string SUPPRESSED = 'address suppressed';

    public const string PUSH_OFF = 'push switched off';

    public const string NUMBER_ERASED = 'its number was erased';

    public const string STAFFING_ERASED = 'the event\'s staffing was erased';

    /** A text or a WhatsApp message waiting for credits lapses after this, or when its event starts (sc-3946). */
    public const string CREDITS_WAIT = 'PT48H';

    /** @var array<string, AudienceResolverInterface> */
    private array $resolvers = [];

    /** @var array<string, ReleasesDueInterface> */
    private array $releasers = [];

    /**
     * @param iterable<AudienceResolverInterface> $resolvers
     * @param iterable<ReleasesDueInterface>      $releasers
     */
    public function __construct(
        private readonly Connection $connection,
        private readonly NotificationRegistry $notificationRegistry,
        private readonly ChannelSelector $channelSelector,
        private readonly EventMuteRepository $eventMuteRepository,
        private readonly NotificationPreferencesInterface $notificationPreferences,
        private readonly EmailSuppressions $emailSuppressions,
        private readonly GuestMessagesChanged $guestMessagesChanged,
        private readonly GuestReach $guestReach,
        private readonly EventSmsDestinations $eventSmsDestinations,
        private readonly UsageMeter $usageMeter,
        private readonly WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private readonly WhatsAppSubsidy $whatsAppSubsidy,
        private readonly MessagesStop $messagesStop,
        private readonly ClockInterface $clock,
        private readonly LoggerInterface $logger,
        private readonly EntityManagerInterface $entityManager,
        #[AutowireIterator(AudienceResolverInterface::TAG)]
        iterable $resolvers,
        #[AutowireIterator(ReleasesDueInterface::TAG)]
        iterable $releasers = [],
    ) {
        foreach ($resolvers as $resolver) {
            $this->resolvers[$resolver->kind()->value] = $resolver;
        }

        foreach ($releasers as $releaser) {
            foreach ($releaser->types() as $name) {
                $this->releasers[$name] = $releaser;
            }
        }
    }

    /** @return bool whether there was anything due to handle */
    public function step(): bool
    {
        return $this->fanOutNext(NotificationPriority::Urgent)
            || $this->sendNext(NotificationPriority::Urgent)
            || $this->fanOutNext(NotificationPriority::Info)
            || $this->sendNext(NotificationPriority::Info);
    }

    private function fanOutNext(NotificationPriority $atMost): bool
    {
        $now = $this->clock->now();
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET claimed_at = :now, claimed_until = :lease
                WHERE id = (
                    SELECT id FROM scheduled_notifications
                    WHERE status = :pending
                      AND due_at <= :now
                      AND priority <= :priority
                      AND (claimed_until IS NULL OR claimed_until < :now)
                    ORDER BY due_at, id
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                )
                RETURNING id, type, source_id, event_id, organisation_id, due_at, send_by, created_at AS queued_at, audience, payload, priority, fanned_out_after
                SQL,
            [
                'now' => $now,
                'lease' => $now->add(new DateInterval(self::LEASE)),
                'pending' => ScheduledNotificationStatus::Pending->value,
                'priority' => $atMost->value,
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'lease' => Types::DATETIME_IMMUTABLE],
        );

        if (false === $row) {
            return false;
        }

        $id = Type\string()->coerce($row['id']);

        try {
            $this->fanOut($id, $row, $now);
        } catch (Throwable $failure) {
            $this->finishScheduled($id, ScheduledNotificationStatus::Failed, $failure::class);
            $this->logger->error('A scheduled notification could not be fanned out.', ['scheduled' => $id, 'reason' => $failure::class]);
        }

        return true;
    }

    /** @param array<string, mixed> $row */
    private function fanOut(string $id, array $row, DateTimeImmutable $now): void
    {
        $typeName = Type\string()->coerce($row['type']);

        if (!$this->notificationRegistry->has($typeName)) {
            $this->finishScheduled($id, ScheduledNotificationStatus::Failed, 'unregistered type');

            return;
        }

        $type = $this->notificationRegistry->type($typeName);
        $releaser = $this->releasers[$typeName] ?? null;
        $sendBy = self::sendBy($type, $row);

        if (null !== $sendBy && $sendBy < $now) {
            $this->stop($id, $row, $releaser, ScheduledNotificationStatus::TooLate, 'too late', $now);

            return;
        }

        $eventId = Type\nullable(Type\string())->coerce($row['event_id']);
        $event = null === $eventId ? null : $this->eventState($eventId);
        $deleted = null === $eventId ? $this->organisationDeleted($row['organisation_id']) : true === $event?->deleted;
        $verdict = match (true) {
            null !== $eventId => EventGate::verdict($this->eventRule($type, $row), $event, $now),
            $deleted => EventVerdict::Hold,
            default => EventVerdict::Send,
        };

        if (EventVerdict::Cancel === $verdict) {
            $this->stop($id, $row, $releaser, ScheduledNotificationStatus::Cancelled, 'the event no longer takes it', $now);

            return;
        }

        if (EventVerdict::Hold === $verdict && ($deleted || null !== $releaser)) {
            $this->holdScheduled($id, $now, $deleted ? NotificationHold::Deleted : NotificationHold::Paused);

            return;
        }

        if (null !== $releaser && null !== $this->messagesStop->stoppedAtOn($row['organisation_id'], $eventId)) {
            $this->connection->transactional(function () use ($id, $row, $releaser, $now): void {
                if ($this->lockPending($id)) {
                    $releaser->messagesStopped(Type\string()->coerce($row['source_id']), $now);
                    $this->finishScheduled($id, ScheduledNotificationStatus::Cancelled, MessagesStop::OUTCOME);
                }
            });

            return;
        }

        if (null !== $releaser) {
            $release = $releaser->prepareRelease(Type\string()->coerce($row['source_id']), $now);
            $this->connection->transactional(function () use ($id, $release): void {
                if ($this->lockPending($id)) {
                    $release();
                    $this->finishScheduled($id, ScheduledNotificationStatus::FannedOut, null);
                }
            });

            return;
        }

        if (!$type->isStillDue(self::dict($row['payload']))) {
            $this->finishScheduled($id, ScheduledNotificationStatus::Cancelled, 'no longer due');

            return;
        }

        $audience = Audience::fromArray(self::dict($row['audience']));
        $resolver = $this->resolvers[$audience->kind->value] ?? null;

        if (null === $resolver) {
            $this->finishScheduled($id, ScheduledNotificationStatus::Failed, Str\format('nothing resolves a %s audience yet', $audience->kind->value));

            return;
        }

        $after = Type\nullable(Type\string())->coerce($row['fanned_out_after']);
        $recipients = $resolver->resolve($audience, null === $after ? null : Uuid::fromString($after), self::CHUNK);

        $this->connection->transactional(function () use ($id, $type, $audience, $recipients, $eventId, $row, $now, $sendBy): void {
            if ($this->staffingErased($audience, $eventId)) {
                $this->finishScheduled($id, ScheduledNotificationStatus::Cancelled, self::STAFFING_ERASED);

                return;
            }

            if (!$this->lockPending($id)) {
                return;
            }

            $this->writeDeliveries($id, $type, $audience, $recipients, $eventId, self::dict($row['payload']), self::moment($row['due_at']) ?? $now, $sendBy);

            if (Iter\count($recipients) < self::CHUNK) {
                $this->finishScheduled($id, ScheduledNotificationStatus::FannedOut, null);
            } else {
                $this->connection->executeStatement(
                    'UPDATE scheduled_notifications SET fanned_out_after = :after, held = NULL, claimed_until = NULL WHERE id = :id',
                    ['after' => Iter\last($recipients)?->toRfc4122(), 'id' => $id],
                );
            }
        });
    }

    /** @param array<string, mixed> $row */
    private function stop(string $id, array $row, ?ReleasesDueInterface $releaser, ScheduledNotificationStatus $status, string $outcome, DateTimeImmutable $now): void
    {
        if (null === $releaser) {
            $this->finishScheduled($id, $status, $outcome);

            return;
        }

        $this->connection->transactional(function () use ($id, $row, $releaser, $status, $outcome, $now): void {
            if ($this->lockPending($id)) {
                $releaser->stopped(Type\string()->coerce($row['source_id']), $status, $now);
                $this->finishScheduled($id, $status, $outcome);
            }
        });
    }

    /** Before fan-out, because a deleted event's or organisation's audience resolves to nobody (sc-104, sc-17126), and a released type decides its audience as it goes (sc-3963). Its lease is its recheck. */
    private function holdScheduled(string $id, DateTimeImmutable $now, NotificationHold $held = NotificationHold::Deleted): void
    {
        $this->connection->executeStatement(
            'UPDATE scheduled_notifications SET held = :held, claimed_until = :recheck WHERE id = :id AND status = :pending',
            [
                'held' => $held->value,
                'recheck' => $now->add(new DateInterval(self::HOLD_RECHECK)),
                'id' => $id,
                'pending' => ScheduledNotificationStatus::Pending->value,
            ],
            ['recheck' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Cancelled or replaced since the claim: the scheduler's update waits on this lock, or this sees what it wrote. */
    private function lockPending(string $id): bool
    {
        return false !== $this->connection->fetchOne(
            'SELECT 1 FROM scheduled_notifications WHERE id = :id AND status = :pending FOR UPDATE',
            ['id' => $id, 'pending' => ScheduledNotificationStatus::Pending->value],
        );
    }

    /**
     * A guest's channels are decided as it fans out, through the rule a message's Send reads (sc-3974, sc-112821): their invitation's, or email, and one the organisation can't reach is recorded Not sent with why, while it is still due to them. A text waits for the morning their time, and lapses once what it is about closes for them.
     *
     * @param list<Uuid>           $recipients
     * @param array<string, mixed> $payload
     */
    private function writeDeliveries(string $scheduledId, NotificationTypeInterface $type, Audience $audience, array $recipients, ?string $eventId, array $payload, DateTimeImmutable $dueAt, ?DateTimeImmutable $sendBy): void
    {
        $kind = $audience->kind;
        $sourceId = Type\string()->coerce($this->connection->fetchOne('SELECT source_id FROM scheduled_notifications WHERE id = :id', ['id' => $scheduledId]));
        $now = $this->clock->now();
        $values = [];
        $types = ['due' => Types::DATETIME_IMMUTABLE, 'now' => Types::DATETIME_IMMUTABLE];
        $parameters = [
            'scheduled' => $scheduledId,
            'event' => $eventId,
            'type' => $type->name(),
            'source' => $sourceId,
            'kind' => $kind->value,
            'collapse' => $type->collapseKey($payload),
            'due' => $dueAt,
            'now' => $now,
        ];

        foreach ($this->planned($type, $audience, $recipients, $eventId, $payload, $sendBy) as [$recipient, $channel, $planned, $rowSendBy]) {
            $row = Iter\count($values);
            $urgent = NotificationPriority::Urgent === $type->priority() || NotificationChannel::InApp === $channel;
            $notSent = null !== $planned && !$planned->isQueued() && $type->isStillDue($payload, $recipient) ? $planned->notSent : null;
            $values[] = Str\format(
                '(:id%1$d, :scheduled, :event, :type, :source, :kind, :recipient%1$d, :channel%1$d, :priority%1$d, :collapse, :status%1$d, :notSent%1$d, :address%1$d, :due, :next%1$d, :sendBy%1$d, 0, :now, :finished%1$d)',
                $row,
            );
            $parameters['status' . $row] = (null === $notSent ? NotificationDeliveryStatus::Pending : NotificationDeliveryStatus::Failed)->value;
            $parameters['notSent' . $row] = $notSent?->value;
            $parameters['address' . $row] = $planned?->address;
            $parameters['next' . $row] = null === $notSent ? $planned?->notBefore ?? $dueAt : $dueAt;
            $parameters['sendBy' . $row] = $rowSendBy?->setTimezone(new DateTimeZone('UTC'));
            $parameters['finished' . $row] = null === $notSent ? null : $now;
            $types['next' . $row] = Types::DATETIME_IMMUTABLE;
            $types['sendBy' . $row] = Types::DATETIME_IMMUTABLE;
            $types['finished' . $row] = Types::DATETIME_IMMUTABLE;
            $parameters['id' . $row] = Uuid::v7()->toRfc4122();
            $parameters['recipient' . $row] = $recipient->toRfc4122();
            $parameters['channel' . $row] = $channel->value;
            $parameters['priority' . $row] = ($urgent ? NotificationPriority::Urgent : $type->priority())->value;
        }

        if ([] === $values) {
            return;
        }

        $this->connection->executeStatement(
            Str\format(
                <<<'SQL'
                    INSERT INTO notification_deliveries (
                        id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel,
                        priority, collapse_key, status, not_sent_reason, address, due_at, next_attempt_at, send_by, attempts, created_at, finished_at
                    ) VALUES %s
                    ON CONFLICT (type, source_id, recipient_kind, recipient_id, channel, round) DO NOTHING
                    SQL,
                Str\join($values, ', '),
            ),
            $parameters,
            $types,
        );
    }

    /**
     * @param list<Uuid>           $recipients
     * @param array<string, mixed> $payload
     *
     * @return list<array{Uuid, NotificationChannel, ?PlannedDelivery, ?DateTimeImmutable}>
     */
    private function planned(NotificationTypeInterface $type, Audience $audience, array $recipients, ?string $eventId, array $payload, ?DateTimeImmutable $sendBy): array
    {
        $kind = $audience->kind;

        if (NotificationAudienceKind::Staff === $kind && Iter\contains($type->channels(), NotificationChannel::Sms)) {
            return $this->plannedForStaff($type, $audience, $recipients, $sendBy);
        }

        if (null !== $eventId && NotificationAudienceKind::Guest === $kind) {
            $closes = $type instanceof ClosesForGuestsInterface ? $type->closesFor($payload, $recipients) : [];
            $planned = $type instanceof GuestChannelsInterface
                ? $this->guestReach->bySwitches(Uuid::fromString($eventId), $recipients, $type->emails($payload), $type->texts($payload))
                : $this->guestReach->automatic(Uuid::fromString($eventId), $recipients, $type instanceof ChannelsByPayloadInterface ? $type->channelsFor($payload) : $type->channels());

            return Vec\map(
                $planned,
                static fn (array $row): array => [
                    $row[1]->recipientId,
                    $row[0],
                    $row[1],
                    Iter\contains([NotificationChannel::Sms, NotificationChannel::WhatsApp], $row[0]) ? $closes[$row[1]->recipientId->toRfc4122()] ?? $sendBy : $sendBy,
                ],
            );
        }

        $muted = null === $eventId || NotificationAudienceKind::Member !== $kind ? [] : $this->eventMuteRepository->findMutedAmong($eventId, $recipients);
        $rows = [];

        foreach ($recipients as $recipient) {
            foreach ($this->channelSelector->select($kind, $recipient, $type->category(), $type->channels(), Iter\contains($muted, $recipient->toRfc4122())) as $channel) {
                $rows[] = [$recipient, $channel, null, $sendBy];
            }
        }

        return $rows;
    }

    /**
     * A recipient the resolver gives a number is texted at it; the rest are pushed (sc-96965).
     *
     * @param list<Uuid> $recipients
     *
     * @return list<array{Uuid, NotificationChannel, ?PlannedDelivery, ?DateTimeImmutable}>
     */
    private function plannedForStaff(NotificationTypeInterface $type, Audience $audience, array $recipients, ?DateTimeImmutable $sendBy): array
    {
        $resolver = $this->resolvers[NotificationAudienceKind::Staff->value] ?? throw new LogicException('Nothing resolves a staff audience.');
        $rows = [];

        foreach ($recipients as $recipient) {
            $number = $resolver->recipient($audience, $recipient)?->emailAddress;

            if (null !== $number) {
                $rows[] = [$recipient, NotificationChannel::Sms, new PlannedDelivery($recipient, '', $number, null), $sendBy];

                continue;
            }

            foreach ($this->channelSelector->select(NotificationAudienceKind::Staff, $recipient, $type->category(), $type->channels(), false) as $channel) {
                $rows[] = [$recipient, $channel, null, $sendBy];
            }
        }

        return $rows;
    }

    /**
     * A push to a person on the staff that did not go, because their devices are gone or Event day push was switched off since, is texted in its place when the audience now names their number (sc-96965). Any other failure leaves their account the recipient, whose push delivery is already written, so nothing more goes.
     */
    private function textInPlaceOfPush(string $scheduledId): void
    {
        $row = $this->connection->fetchAssociative(
            'SELECT type, event_id, audience, payload, send_by, created_at AS queued_at FROM scheduled_notifications WHERE id = :id',
            ['id' => $scheduledId],
        );

        if (false === $row || !$this->notificationRegistry->has(Type\string()->coerce($row['type']))) {
            return;
        }

        $type = $this->notificationRegistry->type(Type\string()->coerce($row['type']));
        $payload = self::dict($row['payload']);

        if (!Iter\contains($type->channels(), NotificationChannel::Sms) || !$type->isStillDue($payload)) {
            return;
        }

        $audience = Audience::fromArray(self::dict($row['audience']));
        $resolver = $this->resolvers[$audience->kind->value] ?? null;

        if (null === $resolver) {
            return;
        }

        $eventId = Type\nullable(Type\string())->coerce($row['event_id']);
        $recipients = $resolver->resolve($audience, null, self::CHUNK);

        $this->connection->transactional(function () use ($scheduledId, $type, $audience, $recipients, $eventId, $payload, $row): void {
            if (!$this->staffingErased($audience, $eventId)) {
                $this->writeDeliveries($scheduledId, $type, $audience, $recipients, $eventId, $payload, $this->clock->now(), self::sendBy($type, $row));
            }
        });
    }

    /** Inside the transaction that writes deliveries, before any other lock and for every audience: the erasure locks the event and then the rows, so a fan-out that took its row first would deadlock with it (sc-210734), and a worker resolved before it is never written back after (sc-210718). */
    private function staffingErased(Audience $audience, ?string $eventId): bool
    {
        if (null === $eventId) {
            return false;
        }

        $erased = true === $this->connection->fetchOne('SELECT staffing_erased_at IS NOT NULL FROM events WHERE id = :id FOR KEY SHARE', ['id' => $eventId]);

        return $erased && NotificationAudienceKind::Staff === $audience->kind;
    }

    private function sendNext(NotificationPriority $atMost): bool
    {
        $now = $this->clock->now();
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                UPDATE notification_deliveries
                SET claimed_at = :now, claimed_until = :lease, credit_release_slot_id = NULL
                WHERE id = (
                    SELECT id FROM notification_deliveries
                    WHERE status = :pending
                      AND next_attempt_at <= :now
                      AND priority <= :priority
                      AND (claimed_until IS NULL OR claimed_until < :now)
                    ORDER BY next_attempt_at,
                             CASE WHEN credit_release_slot_id IS NULL THEN created_at ELSE next_attempt_at END,
                             COALESCE(credit_release_slot_id, id)
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                )
                RETURNING id
                SQL,
            [
                'now' => $now,
                'lease' => $now->add(new DateInterval(self::LEASE)),
                'pending' => NotificationDeliveryStatus::Pending->value,
                'priority' => $atMost->value,
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'lease' => Types::DATETIME_IMMUTABLE],
        );

        if (false === $row) {
            return false;
        }

        $id = Type\string()->coerce($row['id']);

        try {
            $this->deliver($id, $now);
        } catch (Throwable $failure) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, $failure::class);
            $this->logger->error('A notification could not be delivered.', ['delivery' => $id, 'reason' => $failure::class]);
        }

        return true;
    }

    private function deliver(string $id, DateTimeImmutable $now): void
    {
        $row = $this->delivery($id);
        $typeName = Type\string()->coerce($row['type']);

        if (!$this->notificationRegistry->has($typeName)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'unregistered type');

            return;
        }

        $type = $this->notificationRegistry->type($typeName);
        $verdict = $this->check($type, $row, $now);

        if (EventVerdict::Send !== $verdict) {
            return;
        }

        $this->readingDeletedEvents(
            NotificationEventRule::DeletionNotice === $this->eventRule($type, $row),
            fn () => $this->send($id, $row, $type, $now),
        );
    }

    /**
     * A deletion notice still goes once its event is deleted, so it reads that event, which every other read leaves out.
     *
     * @param Closure(): mixed $read
     */
    private function readingDeletedEvents(bool $deletionNotice, Closure $read): void
    {
        $filters = $this->entityManager->getFilters();
        $unfiltered = $deletionNotice && $filters->isEnabled('soft_delete');

        if ($unfiltered) {
            $filters->disable('soft_delete');
        }

        try {
            $read();
        } finally {
            if ($unfiltered) {
                $filters->enable('soft_delete');
            }
        }
    }

    /** @param array<string, mixed> $row */
    private function eventRule(NotificationTypeInterface $type, array $row): NotificationEventRule
    {
        return $type instanceof EventRuleByPayloadInterface ? $type->eventRuleFor(self::dict($row['payload'])) : $type->eventRule();
    }

    /** @param array<string, mixed> $row */
    private function send(string $id, array $row, NotificationTypeInterface $type, DateTimeImmutable $now): void
    {
        $channel = NotificationChannel::from(Type\string()->coerce($row['channel']));

        if (MessagesStop::covers($type, $channel) && (NotificationHold::MessagesStopped->value === $row['held'] || null !== $this->messagesStop->stoppedAtOn($row['organisation_id'], null))) {
            $this->caughtByStop($id, $row);

            return;
        }

        $audience = Audience::fromArray(self::dict($row['audience']));
        $recipient = ($this->resolvers[$audience->kind->value] ?? null)?->recipient($audience, Uuid::fromString(Type\string()->coerce($row['recipient_id'])));

        if (null === $recipient) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, 'no longer in the audience');

            return;
        }

        $fixed = Type\nullable(Type\string())->coerce($row['address']);

        // The roster can still hold a number whose stored copies are already due to be gone (sc-207430).
        if (null === $fixed && NotificationChannel::Sms === $channel && NotificationAudienceKind::Guest !== $recipient->kind) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, self::NUMBER_ERASED);

            return;
        }

        if (null !== $fixed) {
            $recipient = new Recipient($recipient->kind, $recipient->id, $recipient->name, $recipient->locale, $fixed);
        }

        if (NotificationChannel::Email === $channel && !$type->reachesSuppressed() && null !== $recipient->emailAddress && $this->emailSuppressions->isSuppressed($recipient->emailAddress)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, self::SUPPRESSED);

            return;
        }

        $sender = $this->notificationRegistry->sender($channel);

        if (null === $sender) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, Str\format('nothing sends %s yet', $channel->value));

            return;
        }

        $collapseKey = $type->collapseKey(self::dict($row['payload']));

        if (null !== $collapseKey && NotificationChannel::Sms === $channel && $this->goesWithWhatsApp($row, $collapseKey, $now)) {
            return;
        }

        $collapsed = null === $collapseKey ? [] : $this->claimCollapsible($row, $collapseKey, $now);
        $payloads = [self::dict($row['payload']), ...Vec\map($collapsed, static fn (array $sibling): array => self::dict($sibling['payload']))];

        $rendered = $type instanceof RendersForDeliveryInterface
            ? $type->renderForDelivery($channel, $recipient, $payloads, $id)
            : $type->render($channel, $recipient, $payloads);
        $organisation = \is_string($row['organisation_id']) ? Uuid::fromString($row['organisation_id']) : null;

        if ($type instanceof GuestMessageNotice && null !== $rendered->whatsApp && $type->isWhatsAppChange($rendered->whatsApp)) {
            $hasUtility = $type->changeHasUtilityAtHandOver($rendered->whatsApp->language);

            if (null === $hasUtility) {
                $this->retryChangeApproval($id, $row, $now);

                return;
            }

            if (!$hasUtility && null !== $organisation && null !== $fixed) {
                $this->textChangeInstead($id, $organisation, $fixed, $now);

                return;
            }

            if (!$hasUtility) {
                $this->finishDelivery(
                    $id,
                    NotificationDeliveryStatus::Failed,
                    'the template no longer has utility approval',
                    notSent: DeliveryNotSentReason::Failed,
                );

                return;
            }
        }

        if ($type instanceof WhatsAppTemplateAtHandOverInterface && null !== $rendered->whatsApp) {
            $available = $type->whatsAppAvailableAtHandOver($rendered->whatsApp);

            if (null === $available) {
                $this->retryChangeApproval($id, $row, $now);

                return;
            }

            if (!$available) {
                $this->emailReminderInstead($id, $now, 'the template is not approved as Utility in that language', DeliveryNotSentReason::WhatsAppNoticeUnavailable);

                return;
            }
        }

        $reservation = null;
        $use = null;
        $subsidised = $type instanceof WhatsAppTapNotice && $this->whatsAppSubsidy->hasReservation($id);

        $guestChannel = match (true) {
            NotificationChannel::WhatsApp === $channel => GuestChannel::WhatsApp,
            NotificationChannel::Sms === $channel && ($type->isGuestMessage() || $type instanceof PaidTextInterface) => GuestChannel::Texts,
            default => null,
        };
        $refused = null !== $organisation && null !== $guestChannel && null !== $recipient->emailAddress
            ? $this->guestReach->refusalAtHandOver($organisation, $guestChannel, $recipient->emailAddress, $type->isGuestMessage() && !$rendered->whatsAppSession)
            : null;

        $refused ??= $rendered->notSent;
        if (null === $refused && NotificationChannel::Sms === $channel && $type->isGuestMessage()) {
            $country = EventSmsDestinations::country($recipient->emailAddress);
            if (null !== $country && $this->eventSmsDestinations->closed($country)) {
                $refused = DeliveryNotSentReason::SmsDestinationUnavailable;
            }
        }
        if (null === $refused && true === $rendered->whatsApp?->categoryConfirmed && WhatsAppInvitationTemplate::excludesUsNumber($rendered->whatsApp->category, $recipient->emailAddress)) {
            $refused = DeliveryNotSentReason::UsNumber;
        }

        if (null !== $refused && NotificationChannel::WhatsApp === $channel && $type instanceof WhatsAppTemplateAtHandOverInterface) {
            $this->emailReminderInstead($id, $now, 'the number may no longer be sent this', $refused);

            return;
        }

        if (null !== $refused) {
            if (DeliveryNotSentReason::SmsDestinationUnavailable === $refused && \is_string($row['usage_reservation_id'])) {
                $this->giveBackHeldBefore($id, Uuid::fromString($row['usage_reservation_id']));
            }
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'the number may no longer be sent this', notSent: $refused);

            return;
        }

        $setAside = \is_string($row['usage_reservation_id'] ?? null) ? Uuid::fromString($row['usage_reservation_id']) : null;

        if (null !== $setAside && $type instanceof SetAsideBeforeInterface && $this->usageMeter->isUnfunded($setAside)) {
            $this->unfunded($id);
            $setAside = null;
        }

        if (null === $setAside && $type instanceof SetAsideBeforeInterface && $type->isTooLate(self::dict($row['payload']), $now)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::TooLate, 'too late', notSent: DeliveryNotSentReason::WaitedForCredits);

            return;
        }

        $waits = !$type instanceof PaidTextInterface || $type->waitsForCredits();
        $needsCredits = $type->isGuestMessage() || $type instanceof PaidTextInterface || ($type instanceof SetAsideBeforeInterface && null === $setAside);

        if (!$subsidised && (NotificationChannel::Sms === $channel || NotificationChannel::WhatsApp === $channel) && $needsCredits && null !== $organisation) {
            if (NotificationHold::Credits->value === $row['held'] && $this->creditsWaitExpired($row, $now)) {
                $this->finishDelivery($id, NotificationDeliveryStatus::TooLate, 'too late', notSent: DeliveryNotSentReason::WaitedForCredits);

                return;
            }

            $line = $type instanceof UsageLineInterface ? $type->usageLine(self::dict($row['payload'])) : UsageLine::Other;
            $use = NotificationChannel::Sms === $channel
                ? SmsMeteredUse::of($recipient->emailAddress, SmsSegmentCounter::count($rendered->body)->parts, $line, SmsMeteredUse::checkedRates(self::dict($row['payload'])))
                : WhatsAppMeteredUse::of($recipient->emailAddress, $rendered->whatsAppRate ?? $rendered->whatsApp?->category ?? $this->whatsAppNoticeTemplate->category, $line);

            if (null === $use) {
                $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'a message with no country to price it by', attempted: true);

                return;
            }

            $eventId = Type\nullable(Type\string())->coerce($row['event_id']);
            $morning = match (true) {
                null === $recipient->emailAddress => null,
                $type instanceof PaidTextInterface => $type->releaseAt(self::dict($row['payload']), $recipient->emailAddress, $now),
                null === $eventId || $type instanceof SetAsideBeforeInterface => null,
                default => $this->guestReach->releaseAt(Uuid::fromString($eventId), $recipient->emailAddress, $type instanceof GuestMessageNotice && $type->goesAtOnce(self::dict($row['payload']), $recipient->id, $now)),
            };

            if (null !== $morning) {
                $forecast = $this->usageMeter->forecast($organisation, [$use]);

                match (true) {
                    isset($forecast->unpriced[0]) => $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'unpriced', notSent: $forecast->unpriced[0]->notSent()),
                    $forecast->covered[0] => $this->waitForMorning($id, $row, $morning),
                    $waits => $this->waitForCredits($id, $row, $now),
                    default => $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'no credits', notSent: DeliveryNotSentReason::NoCredits),
                };

                return;
            }

            try {
                $reservation = $this->usageMeter->reserve($organisation, $use);
            } catch (ReservationRefused) {
                $subsidised = $type instanceof WhatsAppTapNotice && null !== $use->country && $type->mayBeSubsidised(self::dict($row['payload']))
                    && $this->whatsAppSubsidy->reserve($id, $organisation, $use->country, $now);

                if (!$subsidised) {
                    $this->withoutCredits($id, $type, $row, $waits, $now);

                    return;
                }
            } catch (Unpriced $unpriced) {
                $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'unpriced', notSent: $unpriced->gap->notSent());

                return;
            }
        }

        // Set aside before it was queued (sc-14611): it goes on that hold whatever the credits do now.
        $heldBefore = null === $reservation && (NotificationChannel::Sms === $channel || NotificationChannel::WhatsApp === $channel)
            ? $setAside
            : null;
        $hold = $reservation?->reservationId ?? $heldBefore;

        // A paid message goes only on credits still set aside for it (sc-127811).
        if (null !== $hold && !$this->usageMeter->handOff($hold)) {
            if ($this->usageMeter->isUnfunded($hold)) {
                $this->unfunded($id);
                $this->withoutCredits($id, $type, $row, $waits, $now);
                $this->release($collapsed);

                return;
            }

            $this->stopUncovered($id);
            $this->release($collapsed);

            return;
        }

        try {
            $providerId = $sender->send(Uuid::fromString($id), $recipient, $type->category(), $rendered, $collapseKey);
        } catch (Unreachable $unreachable) {
            if ($subsidised) {
                $this->whatsAppSubsidy->release($id);
            }

            $this->giveBackCredits($reservation);
            $this->giveBackHeldBefore($id, $heldBefore);

            if (!$this->forgetIfCancelled($id)) {
                $this->finishDelivery($id, NotificationDeliveryStatus::Failed, $unreachable->getMessage(), attempted: true, providerCode: $unreachable->providerCode);
            }

            $this->release($collapsed);

            return;
        } catch (Throwable $failure) {
            if ($subsidised) {
                $this->whatsAppSubsidy->release($id);
            }

            $this->giveBackCredits($reservation);

            if (null !== $heldBefore) {
                $this->usageMeter->handBack($heldBefore);
            }

            $this->failed($row, $failure);
            $this->release($collapsed);

            return;
        }

        if (null !== $reservation && null !== $use && NotificationChannel::WhatsApp !== $channel) {
            $this->usageMeter->settle($reservation->reservationId, $id, $use);
        }

        $settledBefore = null !== $heldBefore && NotificationChannel::Sms === $channel ? SmsMeteredUse::of($recipient->emailAddress, SmsSegmentCounter::count($rendered->body)->parts) : null;

        if (null !== $heldBefore && null !== $settledBefore) {
            $this->usageMeter->settle($heldBefore, $id, $settledBefore);
            // Set aside at the most a text can take: what it did not take goes back now.
            $this->usageMeter->release($heldBefore);
            $this->connection->executeStatement('UPDATE notification_deliveries SET usage_reservation_id = NULL WHERE id = :id', ['id' => $id]);
        }

        // Meta's status settles a WhatsApp hold at the category it billed, and a failed one gives it back, so the delivery carries its hold from the moment it reads Sent (sc-110578).
        $this->finishDelivery($id, NotificationDeliveryStatus::Sent, null, attempted: true, providerId: $providerId, reservation: NotificationChannel::WhatsApp === $channel ? $reservation?->reservationId : null);

        foreach ($collapsed as $sibling) {
            $this->connection->executeStatement(
                <<<'SQL'
                    UPDATE notification_deliveries
                    SET status = :sent, collapsed_into = :into, finished_at = :now, claimed_until = NULL
                    WHERE id = :id
                    SQL,
                ['sent' => NotificationDeliveryStatus::Sent->value, 'into' => $id, 'now' => $now, 'id' => $sibling['id']],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
        }
    }

    /** @param array<string, mixed> $row */
    private function retryChangeApproval(string $id, array $row, DateTimeImmutable $now): void
    {
        if ($this->creditsWaitExpired($row, $now)) {
            $reason = NotificationHold::Credits->value === $row['held'] ? DeliveryNotSentReason::WaitedForCredits : null;
            $this->finishDelivery($id, NotificationDeliveryStatus::TooLate, 'too late', notSent: $reason);

            return;
        }

        if ($this->forgetIfCancelled($id)) {
            return;
        }

        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET next_attempt_at = :recheck, claimed_until = NULL
                WHERE id = :id AND status = :pending AND claimed_at = :claimed
                SQL,
            [
                'recheck' => self::nextWholeMinute($this->clock->now()),
                'id' => $id,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'claimed' => $now,
            ],
            ['recheck' => Types::DATETIME_IMMUTABLE, 'claimed' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** A reminder's guest stopped WhatsApp, or its template lost its Utility approval, while it waited (sc-181859): emailed instead, unless that day's email already went to them, or failed as an email with No email address, as the fan-out records it. */
    private function emailReminderInstead(string $id, DateTimeImmutable $now, string $reason, DeliveryNotSentReason $notSent): void
    {
        $changed = $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET channel = :email, address = g.email, claimed_until = NULL, held = NULL
                FROM guests g
                WHERE d.id = :id AND g.id = d.recipient_id AND d.channel = :whatsapp AND d.status = :pending AND d.claimed_at = :claimed
                  AND g.email IS NOT NULL AND g.email <> ''
                  AND NOT EXISTS (
                      SELECT 1 FROM notification_deliveries e
                      WHERE e.type = d.type AND e.source_id = d.source_id AND e.recipient_id = d.recipient_id AND e.channel = :email
                  )
                SQL,
            [
                'email' => NotificationChannel::Email->value,
                'id' => $id,
                'whatsapp' => NotificationChannel::WhatsApp->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'claimed' => $now,
            ],
            ['claimed' => Types::DATETIME_IMMUTABLE],
        );

        if (0 < $changed) {
            $this->guestMessagesChanged->afterDelivery($id);

            return;
        }

        $noAddress = $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET channel = :email, address = NULL
                FROM guests g
                WHERE d.id = :id AND g.id = d.recipient_id AND d.channel = :whatsapp AND d.status = :pending AND d.claimed_at = :claimed
                  AND (g.email IS NULL OR g.email = '')
                  AND NOT EXISTS (
                      SELECT 1 FROM notification_deliveries e
                      WHERE e.type = d.type AND e.source_id = d.source_id AND e.recipient_id = d.recipient_id AND e.channel = :email
                  )
                SQL,
            [
                'email' => NotificationChannel::Email->value,
                'id' => $id,
                'whatsapp' => NotificationChannel::WhatsApp->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'claimed' => $now,
            ],
            ['claimed' => Types::DATETIME_IMMUTABLE],
        );

        $this->finishDelivery(
            $id,
            NotificationDeliveryStatus::Failed,
            $reason,
            notSent: 0 < $noAddress ? DeliveryNotSentReason::NoAddress : $notSent,
        );
    }

    private function textChangeInstead(string $id, Uuid $organisation, string $number, DateTimeImmutable $now): void
    {
        if (null !== $this->guestReach->refusalAtHandOver($organisation, GuestChannel::Texts, $number)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'the number stopped texts', notSent: DeliveryNotSentReason::Failed);

            return;
        }

        $changed = $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET channel = :sms, claimed_until = NULL
                WHERE id = :id AND channel = :whatsapp AND status = :pending AND claimed_at = :claimed
                SQL,
            [
                'sms' => NotificationChannel::Sms->value,
                'id' => $id,
                'whatsapp' => NotificationChannel::WhatsApp->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'claimed' => $now,
            ],
            ['claimed' => Types::DATETIME_IMMUTABLE],
        );

        if (0 < $changed) {
            $this->guestMessagesChanged->afterDelivery($id);
        }
    }

    /** @param array<string, mixed> $row */
    private function withoutCredits(string $id, NotificationTypeInterface $type, array $row, bool $waits, DateTimeImmutable $now): void
    {
        if ($type instanceof WhatsAppTapNotice) {
            $type->markTapRead(self::dict($row['payload']));
        }

        $waits
            ? $this->waitForCredits($id, $row, $now)
            : $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'no credits', notSent: DeliveryNotSentReason::NoCredits);
    }

    /**
     * The credits do not cover it now: it waits and is tried again at the next whole minute, with everything else waiting for credits, in the order it was added, until 48 hours after it was added or, if it was added before its event, until that event starts, when it is recorded Not sent: too late (sc-3946).
     *
     * @param array<string, mixed> $row
     */
    private function waitForCredits(string $id, array $row, DateTimeImmutable $now): void
    {
        if ($this->creditsWaitExpired($row, $now)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::TooLate, 'too late', notSent: DeliveryNotSentReason::WaitedForCredits);

            return;
        }

        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET held = :held, waited_for_credits = TRUE, next_attempt_at = :recheck, claimed_until = NULL WHERE id = :id',
            ['held' => NotificationHold::Credits->value, 'recheck' => self::nextWholeMinute($now), 'id' => $id],
            ['recheck' => Types::DATETIME_IMMUTABLE],
        );

        if (NotificationHold::Credits->value !== $row['held']) {
            $this->guestMessagesChanged->afterDelivery($id);
            $this->waitingChanged(Type\string()->coerce($row['type']), Type\nullable(Type\string())->coerce($row['event_id']));
        }
    }

    /** One set aside before is on the event's Messages only while it waits for credits, so its coming and going are told there. */
    private function waitingChanged(string $type, ?string $eventId): void
    {
        if (null !== $eventId && $this->notificationRegistry->has($type) && $this->notificationRegistry->type($type) instanceof SetAsideBeforeInterface) {
            $this->guestMessagesChanged->onEvent($eventId);
        }
    }

    /** A refund or a reversal took back the credits set aside for it (sc-201663): it needs others. */
    private function unfunded(string $id): void
    {
        $this->connection->executeStatement('UPDATE notification_deliveries SET usage_reservation_id = NULL, waited_for_credits = TRUE WHERE id = :id', ['id' => $id]);
    }

    /** @param array<string, mixed> $row */
    private function creditsWaitExpired(array $row, DateTimeImmutable $now): bool
    {
        // It has its own end to the wait, which can be after its event starts.
        if ($this->notificationRegistry->type(Type\string()->coerce($row['type'])) instanceof SetAsideBeforeInterface) {
            return false;
        }

        $eventId = Type\nullable(Type\string())->coerce($row['event_id']);
        $event = null === $eventId ? null : $this->eventState($eventId);
        $added = self::moment($row['created_at']) ?? $now;

        return $now >= $added->add(new DateInterval(self::CREDITS_WAIT)) || (null !== $event && $added < $event->startsAt && $now >= $event->startsAt);
    }

    /** One tick for every wait for credits, so however the credits arrive, the order by due time is the order held. */
    private static function nextWholeMinute(DateTimeImmutable $now): DateTimeImmutable
    {
        return $now->setTimestamp((Math\div($now->getTimestamp(), 60) + 1) * 60);
    }

    /**
     * The credits cover it, so it no longer reads Held: only the night is left to wait out. Clearing the last error is what tells this wait from a retry's (sc-3966).
     *
     * @param array<string, mixed> $row
     */
    private function waitForMorning(string $id, array $row, DateTimeImmutable $morning): void
    {
        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET held = NULL, next_attempt_at = :morning, last_error = NULL, claimed_until = NULL WHERE id = :id',
            ['morning' => $morning, 'id' => $id],
            ['morning' => Types::DATETIME_IMMUTABLE],
        );

        if (NotificationHold::Credits->value === $row['held']) {
            $this->guestMessagesChanged->afterDelivery($id);
        }
    }

    public function stopReleased(Uuid $reservationId): void
    {
        $ids = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id FROM notification_deliveries WHERE usage_reservation_id = :hold AND status = :pending',
            ['hold' => $reservationId->toRfc4122(), 'pending' => NotificationDeliveryStatus::Pending->value],
        ));

        foreach ($ids as $id) {
            $this->stopUncovered($id);
        }
    }

    /** Its hold went 24 hours without the message going and was released: it is not sent, and sending it again is a new send (sc-127811). */
    private function stopUncovered(string $id): void
    {
        $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'stopped after 24 hours', notSent: DeliveryNotSentReason::StoppedAfter24Hours);
        $this->connection->executeStatement('UPDATE notification_deliveries SET usage_reservation_id = NULL WHERE id = :id', ['id' => $id]);
    }

    /**
     * Soirely stopped the organisation's messages (sc-156159): it never goes, not even once they go again, and what was set aside for it is back in the balance.
     *
     * @param array<string, mixed> $row
     */
    private function caughtByStop(string $id, array $row): void
    {
        $hold = Type\nullable(Type\string())->coerce($row['usage_reservation_id']);
        $this->giveBackHeldBefore($id, null === $hold ? null : Uuid::fromString($hold));
        $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, MessagesStop::OUTCOME, notSent: DeliveryNotSentReason::MessagesStopped);
    }

    /** A hold made before the delivery was queued, given back with the send that failed for good. */
    private function giveBackHeldBefore(string $id, ?Uuid $hold): void
    {
        if (null === $hold) {
            return;
        }

        $this->usageMeter->release($hold);
        $this->connection->executeStatement('UPDATE notification_deliveries SET usage_reservation_id = NULL WHERE id = :id', ['id' => $id]);
    }

    private function giveBackCredits(?Hold $reservation): void
    {
        if (null !== $reservation) {
            $this->usageMeter->release($reservation->reservationId);
        }
    }

    /** @param array<string, mixed> $row */
    private function check(NotificationTypeInterface $type, array $row, DateTimeImmutable $now): EventVerdict
    {
        $id = Type\string()->coerce($row['id']);

        if ($this->forgetIfCancelled($id)) {
            return EventVerdict::Cancel;
        }

        $sendBy = self::sendBy($type, $row);

        if (null !== $sendBy && $sendBy < $now) {
            $type->carriesCode()
                ? $this->finishDelivery($id, NotificationDeliveryStatus::Failed, 'code expired')
                : $this->finishDelivery($id, NotificationDeliveryStatus::TooLate, 'too late', notSent: NotificationHold::Credits->value === ($row['held'] ?? null) ? DeliveryNotSentReason::WaitedForCredits : null);

            return EventVerdict::Cancel;
        }

        $eventId = Type\nullable(Type\string())->coerce($row['event_id']);
        $event = null === $eventId ? null : $this->eventState($eventId);
        $deleted = null === $eventId ? $this->organisationDeleted($row['organisation_id']) : true === $event?->deleted;
        $verdict = match (true) {
            null !== $eventId => EventGate::verdict($this->eventRule($type, $row), $event, $now),
            $deleted => EventVerdict::Hold,
            default => EventVerdict::Send,
        };

        if (EventVerdict::Hold === $verdict) {
            $this->connection->executeStatement(
                'UPDATE notification_deliveries SET held = :held, next_attempt_at = :recheck, claimed_until = NULL WHERE id = :id',
                ['held' => ($deleted ? NotificationHold::Deleted : NotificationHold::Paused)->value, 'recheck' => $now->add(new DateInterval(self::HOLD_RECHECK)), 'id' => $id],
                ['recheck' => Types::DATETIME_IMMUTABLE],
            );

            return $verdict;
        }

        if (EventVerdict::Cancel === $verdict) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, 'the event no longer takes it');

            return $verdict;
        }

        if (!$type->isStillDue(self::dict($row['payload']), Uuid::fromString(Type\string()->coerce($row['recipient_id'])))) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, 'no longer due');

            return EventVerdict::Cancel;
        }

        return NotificationChannel::Push->value === $row['channel'] ? $this->checkPush($type, $row, $eventId, $sendBy, $now) : EventVerdict::Send;
    }

    /**
     * The selector is asked again at send time, since a night's or a pause's hold gives the member hours to change their mind or read the item (sc-20494).
     *
     * @param array<string, mixed> $row
     */
    private function checkPush(NotificationTypeInterface $type, array $row, ?string $eventId, ?DateTimeImmutable $sendBy, DateTimeImmutable $now): EventVerdict
    {
        $id = Type\string()->coerce($row['id']);
        $recipientId = Uuid::fromString(Type\string()->coerce($row['recipient_id']));
        $category = $type->category();
        $kind = NotificationAudienceKind::from(Type\string()->coerce($row['recipient_kind']));
        $muted = null !== $eventId && NotificationAudienceKind::Member === $kind && [] !== $this->eventMuteRepository->findMutedAmong($eventId, [$recipientId]);

        if (!Iter\contains($this->channelSelector->select($kind, $recipientId, $category, $type->channels(), $muted), NotificationChannel::Push)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, match (true) {
                $muted && $category->heldByMute() => 'event muted',
                !$this->notificationPreferences->allows($recipientId, $category, NotificationChannel::Push) => self::PUSH_OFF,
                default => 'push would be the only way they hear',
            });

            return EventVerdict::Cancel;
        }

        $thread = $type->thread(self::dict($row['payload']));

        if (null !== $thread && $this->earlierPushCarries($row, $thread)) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, 'an earlier push carries its item');

            return EventVerdict::Cancel;
        }

        $zone = Type\nullable(Type\string())->coerce($this->connection->fetchOne('SELECT timezone FROM users WHERE id = :id', ['id' => $recipientId->toRfc4122()]) ?: null);
        $morning = QuietHours::releaseAt($category, $now, $zone);

        if (null !== $morning) {
            // A second past the limit, so the morning's check finds it too late rather than holding it again.
            $wakeAt = null !== $sendBy && $sendBy < $morning ? $sendBy->add(new DateInterval('PT1S')) : $morning;
            $this->connection->executeStatement(
                'UPDATE notification_deliveries SET held = :held, next_attempt_at = :wake, claimed_until = NULL WHERE id = :id',
                ['held' => NotificationHold::QuietHours->value, 'wake' => $wakeAt, 'id' => $id],
                ['wake' => Types::DATETIME_IMMUTABLE],
            );

            return EventVerdict::Hold;
        }

        $item = null !== $thread ? $this->threadItem($row, $thread) : $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT i.id IS NOT NULL AS present, i.read_at IS NOT NULL AS read
                FROM notification_deliveries d
                LEFT JOIN notification_items i ON i.id = COALESCE(d.collapsed_into, d.id)
                WHERE d.type = :type AND d.source_id = :source AND d.recipient_kind = :kind AND d.recipient_id = :recipient
                  AND d.channel = :inApp AND d.status = :sent
                SQL,
            [
                'type' => $row['type'],
                'source' => $row['source_id'],
                'kind' => $row['recipient_kind'],
                'recipient' => $row['recipient_id'],
                'inApp' => NotificationChannel::InApp->value,
                'sent' => NotificationDeliveryStatus::Sent->value,
            ],
        );

        $gone = match (true) {
            false === $item => null,
            !Type\bool()->coerce($item['present']) => 'its item has gone',
            Type\bool()->coerce($item['read']) => 'its item was read',
            default => null,
        };

        if (null !== $gone) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Cancelled, $gone);

            return EventVerdict::Cancel;
        }

        return EventVerdict::Send;
    }

    /**
     * A push in the thread that is still waiting, or that went after this one was written, carries the item as it then reads, so this one would repeat it (sc-13214).
     *
     * @param array<string, mixed> $row
     */
    private function earlierPushCarries(array $row, string $thread): bool
    {
        $earlier = $this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT s.payload
                FROM notification_deliveries d
                JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                WHERE d.type = :type AND d.event_id = :event AND d.recipient_kind = :kind AND d.recipient_id = :recipient
                  AND d.channel = :push AND d.id < :id
                  AND (d.status = :pending OR (d.status = :sent AND d.finished_at >= :written))
                SQL,
            [
                'type' => $row['type'],
                'event' => $row['event_id'],
                'kind' => $row['recipient_kind'],
                'recipient' => $row['recipient_id'],
                'push' => NotificationChannel::Push->value,
                'id' => $row['id'],
                'pending' => NotificationDeliveryStatus::Pending->value,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'written' => $row['created_at'],
            ],
        );
        $type = $this->notificationRegistry->type(Type\string()->coerce($row['type']));

        return Iter\any($earlier, static fn (mixed $payload): bool => $type->thread(self::dict($payload)) === $thread);
    }

    /**
     * The member's latest item in the thread: a push goes only while it is unread, as it then reads (sc-13214).
     *
     * @param array<string, mixed> $row
     *
     * @return array{present: bool, read: bool}
     */
    private function threadItem(array $row, string $thread): array
    {
        $item = $this->connection->fetchAssociative(
            'SELECT read_at IS NOT NULL AS read FROM notification_items WHERE user_id = :recipient AND thread = :thread ORDER BY read_at IS NOT NULL, created_at DESC LIMIT 1',
            ['recipient' => $row['recipient_id'], 'thread' => $thread],
        );

        return ['present' => false !== $item, 'read' => false !== $item && Type\bool()->coerce($item['read'])];
    }

    /**
     * A text that shares its collapse key with a WhatsApp to the same person goes as that one message (sc-4329): SMS and WhatsApp to one number are one phone (sc-3954). It is recorded Sent with the WhatsApp once that has gone, waits while the WhatsApp waits, and hands the send to it once it is due.
     *
     * @param array<string, mixed> $row
     */
    private function goesWithWhatsApp(array $row, string $collapseKey, DateTimeImmutable $now): bool
    {
        $whatsApp = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT id, status, held, next_attempt_at, claimed_until
                FROM notification_deliveries
                WHERE recipient_kind = :kind
                  AND recipient_id = :recipient
                  AND channel = :whatsApp
                  AND collapse_key = :collapse
                  AND status IN (:pending, :sent)
                ORDER BY status = :sent DESC, id
                LIMIT 1
                SQL,
            [
                'kind' => $row['recipient_kind'],
                'recipient' => $row['recipient_id'],
                'whatsApp' => NotificationChannel::WhatsApp->value,
                'collapse' => $collapseKey,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'sent' => NotificationDeliveryStatus::Sent->value,
            ],
        );

        if (false === $whatsApp) {
            return false;
        }

        $whatsAppId = Type\string()->coerce($whatsApp['id']);

        if (NotificationDeliveryStatus::Sent->value === $whatsApp['status']) {
            $this->connection->executeStatement(
                'UPDATE notification_deliveries SET status = :sent, collapsed_into = :into, held = NULL, finished_at = :now, claimed_until = NULL WHERE id = :id',
                ['sent' => NotificationDeliveryStatus::Sent->value, 'into' => $whatsAppId, 'now' => $now, 'id' => $row['id']],
                ['now' => Types::DATETIME_IMMUTABLE],
            );

            return true;
        }

        if ($this->lapsedBesideWhatsApp($row, $now)) {
            return true;
        }

        $dueAt = self::moment($whatsApp['next_attempt_at']) ?? $now;
        $claimedUntil = self::moment($whatsApp['claimed_until']);

        if ($dueAt > $now || (null !== $claimedUntil && $claimedUntil >= $now)) {
            $this->connection->executeStatement(
                'UPDATE notification_deliveries SET held = :held, next_attempt_at = :wake, claimed_until = NULL WHERE id = :id',
                ['held' => $whatsApp['held'], 'wake' => $dueAt > $now ? $dueAt : $now->add(new DateInterval(self::LEASE)), 'id' => $row['id']],
                ['wake' => Types::DATETIME_IMMUTABLE],
            );

            return true;
        }

        $this->connection->executeStatement('UPDATE notification_deliveries SET claimed_until = NULL WHERE id = :id', ['id' => $row['id']]);
        $claimed = $this->connection->executeStatement(
            'UPDATE notification_deliveries SET claimed_at = :now, claimed_until = :lease WHERE id = :id AND status = :pending AND (claimed_until IS NULL OR claimed_until < :now)',
            ['now' => $now, 'lease' => $now->add(new DateInterval(self::LEASE)), 'id' => $whatsAppId, 'pending' => NotificationDeliveryStatus::Pending->value],
            ['now' => Types::DATETIME_IMMUTABLE, 'lease' => Types::DATETIME_IMMUTABLE],
        );

        if (1 === $claimed) {
            $this->deliver($whatsAppId, $now);
        }

        return true;
    }

    /**
     * A text waiting on its WhatsApp waits only as long as its own send could have been held (sc-4329): past that it is recorded Not sent: too late, uncharged, and the WhatsApp goes alone.
     *
     * @param array<string, mixed> $row
     */
    private function lapsedBesideWhatsApp(array $row, DateTimeImmutable $now): bool
    {
        $fanOutBy = self::moment($row['fan_out_by']);

        if (null === $fanOutBy || $fanOutBy >= $now) {
            return false;
        }

        $this->finishDelivery(Type\string()->coerce($row['id']), NotificationDeliveryStatus::TooLate, 'too late', notSent: DeliveryNotSentReason::TooLate);

        return true;
    }

    /**
     * @param array<string, mixed> $row
     *
     * @return list<array<string, mixed>>
     */
    private function claimCollapsible(array $row, string $collapseKey, DateTimeImmutable $now): array
    {
        $ids = $this->connection->fetchFirstColumn(
            <<<'SQL'
                UPDATE notification_deliveries
                SET claimed_at = :now, claimed_until = :lease
                WHERE id IN (
                    SELECT id FROM notification_deliveries
                    WHERE status = :pending
                      AND id <> :id
                      AND recipient_kind = :kind
                      AND recipient_id = :recipient
                      AND channel IN (:channels)
                      AND collapse_key = :collapse
                      AND next_attempt_at <= :now
                      AND (claimed_until IS NULL OR claimed_until < :now)
                    ORDER BY id
                    FOR UPDATE SKIP LOCKED
                )
                RETURNING id
                SQL,
            [
                'now' => $now,
                'lease' => $now->add(new DateInterval(self::LEASE)),
                'pending' => NotificationDeliveryStatus::Pending->value,
                'id' => $row['id'],
                'kind' => $row['recipient_kind'],
                'recipient' => $row['recipient_id'],
                'channels' => NotificationChannel::WhatsApp->value === $row['channel'] ? [NotificationChannel::WhatsApp->value, NotificationChannel::Sms->value] : [$row['channel']],
                'collapse' => $collapseKey,
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'lease' => Types::DATETIME_IMMUTABLE, 'channels' => ArrayParameterType::STRING],
        );

        $collapsible = [];

        foreach (Vec\sort(Vec\map($ids, static fn (mixed $id): string => Type\string()->coerce($id))) as $siblingId) {
            $sibling = $this->delivery($siblingId);
            $siblingType = $this->notificationRegistry->has(Type\string()->coerce($sibling['type']))
                ? $this->notificationRegistry->type(Type\string()->coerce($sibling['type']))
                : null;

            if (null === $siblingType) {
                $this->release([$sibling]);

                continue;
            }

            if (NotificationChannel::WhatsApp->value === $row['channel'] && NotificationChannel::Sms->value === $sibling['channel'] && $this->lapsedBesideWhatsApp($sibling, $now)) {
                continue;
            }

            if (EventVerdict::Send === $this->check($siblingType, $sibling, $now)) {
                $collapsible[] = $sibling;
            }
        }

        return $collapsible;
    }

    /** @param array<string, mixed> $row */
    private function failed(array $row, Throwable $failure): void
    {
        $id = Type\string()->coerce($row['id']);
        $attempts = Type\int()->coerce($row['attempts']) + 1;

        if ($this->forgetIfCancelled($id)) {
            return;
        }

        $reason = NotificationChannel::Email->value === $row['channel'] && Iter\contains(EmailFailureReason::recipientKinds(), $row['recipient_kind'])
            ? EmailFailureReason::of($failure)
            : Str\format('%s: %s', $failure::class, $failure->getMessage());

        if ($attempts >= Backoff::ATTEMPTS) {
            $this->finishDelivery($id, NotificationDeliveryStatus::Failed, $reason, attempted: true);
            $this->logger->warning('A notification failed for good after {attempts} attempts.', ['delivery' => $id, 'attempts' => $attempts, 'reason' => $failure::class]);

            return;
        }

        $retryAt = $this->clock->now()->add(new DateInterval(Str\format('PT%dS', Backoff::secondsAfter($attempts, (PseudoRandom\int(0, 2000) - 1000) / 1000))));
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET attempts = :attempts, next_attempt_at = :retry, last_error = :reason, claimed_until = NULL
                WHERE id = :id
                SQL,
            ['attempts' => $attempts, 'retry' => $retryAt, 'reason' => $reason, 'id' => $id],
            ['retry' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @param list<array<string, mixed>> $rows */
    private function release(array $rows): void
    {
        foreach ($rows as $row) {
            if (!$this->forgetIfCancelled(Type\string()->coerce($row['id']))) {
                $this->connection->executeStatement('UPDATE notification_deliveries SET claimed_until = NULL WHERE id = :id', ['id' => $row['id']]);
            }
        }
    }

    /** A cancel leaves the call under way to finish (sc-104, "a cancel during a send"): any attempt that does not end Sent goes with the rest. */
    private function forgetIfCancelled(string $id): bool
    {
        return 0 < $this->connection->executeStatement(
            <<<'SQL'
                DELETE FROM notification_deliveries
                WHERE id = :id
                  AND scheduled_notification_id IN (
                      SELECT id FROM scheduled_notifications WHERE status = :cancelled AND outcome = :byKey
                  )
                SQL,
            ['id' => $id, 'cancelled' => ScheduledNotificationStatus::Cancelled->value, 'byKey' => NotificationScheduler::CANCELLED_BY_KEY],
        );
    }

    /** A refusal by the provider's own list can be reported while its send is still being answered: the delivery stays Failed (sc-218916). */
    private function finishDelivery(string $id, NotificationDeliveryStatus $status, ?string $reason, bool $attempted = false, ?string $providerId = null, ?DeliveryNotSentReason $notSent = null, ?string $providerCode = null, ?Uuid $reservation = null): void
    {
        $finished = $this->connection->fetchAssociative(
            <<<'SQL'
                UPDATE notification_deliveries
                SET status = CASE WHEN not_sent_reason = :providerBlocked THEN :failed ELSE :status END,
                    last_error = CASE
                        WHEN recipient_kind IN (:emailKinds) AND channel = :email AND COALESCE(:reason, last_error) NOT IN (:emailReasons) THEN :unspecified
                        ELSE COALESCE(:reason, last_error)
                    END,
                    not_sent_reason = COALESCE(:notSent, not_sent_reason),
                    attempts = attempts + :attempted,
                    provider_message_id = :provider,
                    provider_code = COALESCE(:providerCode, provider_code),
                    usage_reservation_id = COALESCE(:reservation, usage_reservation_id),
                    held = NULL,
                    finished_at = :now,
                    claimed_until = NULL
                WHERE id = :id
                RETURNING status, type, event_id, scheduled_notification_id, recipient_id, recipient_kind, channel
                SQL,
            [
                'status' => $status->value,
                'providerBlocked' => DeliveryNotSentReason::ProviderBlocked->value,
                'failed' => NotificationDeliveryStatus::Failed->value,
                'reason' => $reason,
                'emailKinds' => EmailFailureReason::recipientKinds(),
                'email' => NotificationChannel::Email->value,
                'emailReasons' => EmailFailureReason::all(),
                'unspecified' => EmailFailureReason::UNSPECIFIED,
                'notSent' => $notSent?->value,
                'attempted' => $attempted ? 1 : 0,
                'provider' => $providerId,
                'providerCode' => $providerCode,
                'reservation' => $reservation?->toRfc4122(),
                'now' => $this->clock->now(),
                'id' => $id,
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'emailKinds' => ArrayParameterType::STRING, 'emailReasons' => ArrayParameterType::STRING],
        );

        if (false !== $finished) {
            $status = NotificationDeliveryStatus::from(Type\string()->coerce($finished['status']));
            $typeName = Type\string()->coerce($finished['type']);
            $eventId = Type\nullable(Type\string())->coerce($finished['event_id']);
            $this->guestMessagesChanged->afterFinished($typeName, $eventId);
            $this->waitingChanged($typeName, $eventId);
            $type = $this->notificationRegistry->has($typeName) ? $this->notificationRegistry->type($typeName) : null;

            if ($type instanceof FollowsDeliveryInterface) {
                $recipient = Type\nullable(Type\string())->coerce($finished['recipient_id']);
                $type->finished(self::dict($this->connection->fetchOne('SELECT payload FROM scheduled_notifications WHERE id = :id', ['id' => $finished['scheduled_notification_id']])), $status, null === $recipient ? null : Uuid::fromString($recipient), NotificationChannel::tryFrom(Type\string()->coerce($finished['channel'])));
            }

            $pushNotTaken = NotificationDeliveryStatus::Failed === $status || (NotificationDeliveryStatus::Cancelled === $status && self::PUSH_OFF === $reason);

            if ($pushNotTaken && NotificationChannel::Push->value === $finished['channel'] && NotificationAudienceKind::Staff->value === $finished['recipient_kind']) {
                $this->textInPlaceOfPush(Type\string()->coerce($finished['scheduled_notification_id']));
            }

            $this->forgetRemovedWorker(Type\string()->coerce($finished['scheduled_notification_id']));
        }

        // The database keeps only a code's hash: its words go once the send is over, not when the rows are pruned.
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications s SET payload = '{}'
                FROM notification_deliveries d
                WHERE d.id = :id AND s.id = d.scheduled_notification_id AND s.type IN (:codeTypes)
                SQL,
            ['id' => $id, 'codeTypes' => $this->notificationRegistry->codeTypes()],
            ['codeTypes' => ArrayParameterType::STRING],
        );
    }

    /** Once nothing of the removal is left to send, whether or not anything went (sc-207430). */
    private function forgetRemovedWorker(string $scheduledId): void
    {
        $over = $this->connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications s
                SET audience = jsonb_set(s.audience, '{conditions}', (s.audience -> 'conditions') || '{"mobile": null, "name": ""}'::jsonb)
                WHERE s.id = :id
                  AND s.audience -> 'conditions' ->> 'removed' IS NOT NULL
                  AND NOT EXISTS (SELECT 1 FROM notification_deliveries p WHERE p.scheduled_notification_id = s.id AND p.status = :pending)
                SQL,
            ['id' => $scheduledId, 'pending' => NotificationDeliveryStatus::Pending->value],
        );

        if (0 < $over) {
            $this->connection->executeStatement('UPDATE notification_deliveries SET address = NULL WHERE scheduled_notification_id = :id AND address IS NOT NULL', ['id' => $scheduledId]);
        }
    }

    private function finishScheduled(string $id, ScheduledNotificationStatus $status, ?string $outcome): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET status = :status, outcome = :outcome, held = NULL, finished_at = :now, claimed_until = NULL
                WHERE id = :id AND status = :pending
                SQL,
            ['status' => $status->value, 'outcome' => $outcome, 'now' => $this->clock->now(), 'id' => $id, 'pending' => ScheduledNotificationStatus::Pending->value],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
        $this->forgetRemovedWorker($id);
    }

    /** @return array<string, mixed> its organisation's from the event when an event's guest audience names none, so a text is metered (sc-112821) */
    private function delivery(string $id): array
    {
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT d.id, d.type, d.source_id, d.event_id, d.created_at, d.recipient_kind, d.recipient_id, d.channel, d.address, d.send_by, d.attempts, d.usage_reservation_id, d.held, COALESCE(s.organisation_id, e.organisation_id) AS organisation_id, s.audience, s.payload, s.send_by AS fan_out_by, s.created_at AS queued_at
                FROM notification_deliveries d
                JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                LEFT JOIN events e ON e.id = d.event_id
                WHERE d.id = :id
                SQL,
            ['id' => $id],
        );

        return false === $row ? throw new LogicException('A claimed delivery has gone.') : $row;
    }

    private function organisationDeleted(mixed $organisationId): bool
    {
        return null !== $organisationId && true === Type\bool()->coerce($this->connection->fetchOne(
            'SELECT deleted_at IS NOT NULL FROM organisations WHERE id = :id',
            ['id' => $organisationId],
        ));
    }

    /** Past the soft-delete filter, so that a deleted event's deletion notices can still go (sc-13214). */
    private function eventState(string $eventId): ?EventState
    {
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                SELECT e.status, e.starts_at_utc, e.ends_at_utc, e.ended_at, (e.deleted_at IS NOT NULL OR o.deleted_at IS NOT NULL) AS deleted
                FROM events e
                JOIN organisations o ON o.id = e.organisation_id
                WHERE e.id = :id
                SQL,
            ['id' => $eventId],
        );

        if (false === $row) {
            return null;
        }

        return new EventState(
            EventStatus::from(Type\string()->coerce($row['status'])),
            self::moment($row['starts_at_utc']) ?? throw new LogicException('An event has no start.'),
            self::moment($row['ends_at_utc']) ?? throw new LogicException('An event has no end.'),
            self::moment($row['ended_at']),
            Type\bool()->coerce($row['deleted']),
        );
    }

    /** @param array<string, mixed> $row */
    private static function sendBy(NotificationTypeInterface $type, array $row): ?DateTimeImmutable
    {
        $stored = self::moment($row['send_by']);

        return null === $stored && $type instanceof LapsesAfterQueuedInterface
            ? self::moment($row['queued_at'])?->add(new DateInterval($type->lapsesAfter()))
            : $stored;
    }

    private static function moment(mixed $stored): ?DateTimeImmutable
    {
        return null === $stored ? null : new DateTimeImmutable(Type\string()->coerce($stored), new DateTimeZone('UTC'));
    }

    /** @return array<string, mixed> */
    private static function dict(mixed $json): array
    {
        return Json\typed(Type\string()->coerce($json), Type\dict(Type\string(), Type\mixed()));
    }
}
