<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Audience\GuestConditions;
use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\ChangeNotices\UntoldChanges;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\DeliveryNotSentReason;
use App\Enum\EventPhase;
use App\Enum\MailProviderReport;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\ScheduledNotificationStatus;
use App\Enum\SmsFailureReason;
use App\Locale\FormerMember;
use DateInterval;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use stdClass;
use Symfony\Component\Translation\LocaleSwitcher;

/** A message as the host reads it (sc-3942): each delivery's state in one word, Sent, Delivered, Read, Reported as spam, Bounced or Not sent with its reason; addresses only for those who manage guests. */
final readonly class GuestMessageSerialiser
{
    public const string QUEUED = 'queued';
    public const string SENT = 'sent';
    public const string DELIVERED = 'delivered';
    /** WhatsApp's read receipt (sc-110578). */
    public const string READ = 'read';
    public const string REPORTED_AS_SPAM = 'reported_as_spam';
    public const string BOUNCED = 'bounced';
    public const string NOT_SENT = 'not_sent';
    public const string EMAIL_CHANGED = 'emailChanged';
    public const string EMAIL_ADDED = 'emailAdded';
    public const string PHONE_ADDED = 'phoneAdded';

    private const array ARRIVED_REPORTS = [MailProviderReport::Delivered->value, MailProviderReport::Read->value, MailProviderReport::Complained->value];

    public const string COUNTDOWN = 'countdown';
    public const string SCHEDULED = 'scheduled';
    public const string CANCELLED = 'cancelled';
    public const string TOO_LATE = 'too_late';
    public const string NOBODY_MATCHED = 'nobody_matched';

    public function __construct(
        private Connection $connection,
        private GuestConditions $guestConditions,
        private ClockInterface $clock,
        private GuestMessageSender $guestMessageSender,
        private GuestMessageTolds $guestMessageTolds,
        private GuestMessageLooks $guestMessageLooks,
        private ChangeNoticeWording $changeNoticeWording,
        private UntoldChanges $untoldChanges,
        private LocaleSwitcher $locale,
        private FormerMember $formerMember,
    ) {
    }

    /**
     * @param list<GuestMessage> $messages
     * @param ?User              $viewer   told which send of theirs each of their own messages came from, as `attempt`
     *
     * @return list<array<string, mixed>>
     */
    public function list(array $messages, ?User $viewer = null): array
    {
        if ([] === $messages) {
            return [];
        }

        $ids = Vec\map($messages, static fn (GuestMessage $message): string => $message->getId()->toRfc4122());
        $knownReached = $this->guestMessageTolds->guestsOn($ids);
        foreach ($this->guestMessageLooks->on($ids) as $id => $guests) {
            $knownReached[$id] = [...$knownReached[$id] ?? [], ...Vec\keys($guests)];
        }
        $present = Dict\flip($this->notRemoved(Vec\unique([...Vec\flat_map($messages, static fn (GuestMessage $message): array => $message->getWentTo() ?? []), ...Vec\flatten(Vec\values($knownReached))])));
        $isPresent = static fn (string $guestId): bool => isset($present[$guestId]);
        $counts = $this->counts(GuestMessageNotice::NAME, $ids, NotificationDeliveryStatus::cases(), Dict\map($knownReached, static fn (array $guests): array => Vec\filter($guests, $isPresent)), true);

        $shown = $this->guestConditions->shownEach($messages[0]->getEvent(), Vec\map($messages, static fn (GuestMessage $message): array => $message->getConditions() ?? []));
        $dues = $this->dues(Vec\map($messages, static fn (GuestMessage $message): string => $message->getId()->toRfc4122()));

        $channels = $this->channels($messages);

        $names = $this->changeRecipientNames($messages);

        return Vec\map(Vec\zip($messages, $shown), function (array $pair) use ($counts, $channels, $dues, $isPresent, $names, $viewer): array {
            [$message, $conditions] = $pair;
            $id = $message->getId()->toRfc4122();

            $count = $counts[$id] ?? ['reached' => 0, 'deliveries' => 0, 'sending' => false];
            $wentTo = $message->getWentTo();
            $recipients = null === $wentTo ? $count['deliveries'] : Iter\count(Vec\filter($wentTo, $isPresent));

            return [
                ...$this->summary($message, $conditions, $channels[$id]['channels'] ?? [], $dues[$id] ?? null, 0 < $recipients, $names),
                ...$count,
                'deliveries' => $recipients,
                ...null !== $viewer && true === $message->getCreatedBy()?->getId()->equals($viewer->getId()) && null !== $message->getIdempotencyKey() ? ['attempt' => $message->getIdempotencyKey()] : [],
            ];
        });
    }

    /** @return array<string, mixed> */
    public function details(GuestMessage $message, bool $addresses): array
    {
        $id = $message->getId()->toRfc4122();
        $deliveries = $this->presentDeliveries($message, $addresses);
        $told = $this->guestMessageTolds->on($id);
        $told = Dict\select_keys($told, $this->notRemoved(Vec\keys($told)));
        $seen = $this->guestMessageLooks->on([$id])[$id] ?? [];
        $seen = Dict\select_keys($seen, $this->notRemoved(Vec\keys($seen)));
        $untold = $this->untold($message, $deliveries);
        $channels = $this->channels([$message])[$id] ?? ['channels' => [], 'toldBy' => []];
        $summary = $this->summary(
            $message,
            $this->guestConditions->shown($message->getEvent(), $message->getConditions() ?? []),
            $channels['channels'],
            $this->dues([$id])[$id] ?? null,
            [] !== $deliveries || [] !== $untold,
            $this->changeRecipientNames([$message]),
        );
        $followUpRecipients = null;
        if (self::SENT === $summary['state'] && null === $message->getFollows()) {
            $recipients = $this->guestMessageSender->recipientsOf($message);
            if (null !== $message->getWentTo() || [] !== $recipients) {
                $followUpRecipients = Iter\count($this->notRemoved($recipients));
            }
        }

        return [
            ...$summary,
            'people' => match ($summary['state']) {
                self::SENT => $summary['people'] ?? Type\nullable(Type\int())->coerce($message->getWentCheck()['people'] ?? null) ?? Iter\count(Vec\unique(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId'])))),
                self::COUNTDOWN, self::SCHEDULED => $this->guestMessageSender->people($message),
                default => null,
            },
            'toldBy' => [] === $channels['channels'] ? $summary['channels'] : $channels['toldBy'],
            'followUpRecipients' => $followUpRecipients,
            'message' => $message->getBody(),
            ...($message->isChange() ? ['changePreview' => $this->changeNoticeWording->preview($message, $this->locale->getLocale(), $this->changeReceiptItems($message))] : []),
            'guestIds' => $message->getChosenGuestIds(),
            'reached' => self::reached($deliveries, [...Vec\keys($told), ...Vec\keys($seen)]),
            'deliveries' => $deliveries,
            'untold' => $untold,
            'told' => [] === $told ? new stdClass() : $told,
            'pageSeen' => [] === $seen ? new stdClass() : $seen,
            'updated' => $this->updated($id) ?: new stdClass(),
            'sending' => self::sending($deliveries),
        ];
    }

    /** @return list<array<string, mixed>> */
    public function presentDeliveries(GuestMessage $message, bool $addresses): array
    {
        $deliveries = $this->deliveries(GuestMessageNotice::NAME, $message->getId()->toRfc4122(), $addresses, NotificationDeliveryStatus::cases());
        $present = Dict\flip($this->notRemoved(Vec\unique(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId'])))));

        return Vec\filter($deliveries, static fn (array $delivery): bool => isset($present[$delivery['guestId']]));
    }

    /**
     * @param list<string> $ids
     *
     * @return list<string>
     */
    public function notRemoved(array $ids): array
    {
        if ([] === $ids) {
            return [];
        }

        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT id::text FROM guests WHERE id IN (:ids) AND removed_at IS NULL AND erased_at IS NULL',
            ['ids' => $ids],
            ['ids' => ArrayParameterType::STRING],
        ));
    }

    /**
     * @param list<array<string, mixed>> $deliveries
     *
     * @return list<array{guestId: string, name: ?string}>
     */
    private function untold(GuestMessage $message, array $deliveries): array
    {
        $delivered = Dict\flip(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId'])));
        $ids = Vec\values(Vec\filter($message->getWentTo() ?? [], static fn (string $id): bool => !isset($delivered[$id])));

        if ([] === $ids) {
            return [];
        }

        return Type\vec(Type\shape(['guestId' => Type\string(), 'name' => Type\nullable(Type\string())]))->coerce($this->connection->fetchAllAssociative(
            'SELECT id::text AS "guestId", full_name AS name FROM guests WHERE id IN (:ids) AND removed_at IS NULL AND erased_at IS NULL ORDER BY full_name NULLS LAST, id',
            ['ids' => $ids],
            ['ids' => ArrayParameterType::STRING],
        ));
    }

    /** @return array<string, non-empty-list<string>> by guest id */
    public function updated(string $messageId, ?string $automaticType = null): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT DISTINCT ON (d.recipient_id, d.channel)
                       d.recipient_id, d.channel, d.address, d.not_sent_reason, g.email, g.mobile,
                       g.mobile_added_at > d.created_at AS mobile_added_since,
                       BOOL_OR(d.channel <> 'email') OVER (PARTITION BY d.recipient_id) AS has_phone_delivery
                FROM notification_deliveries d
                JOIN guests g ON g.id = d.recipient_id
                WHERE d.type = :type AND (d.source_id = :source OR d.event_id = :event)
                ORDER BY d.recipient_id, d.channel, d.created_at DESC, d.id DESC
                SQL,
            ['type' => $automaticType ?? GuestMessageNotice::NAME, 'source' => null === $automaticType ? $messageId : null, 'event' => null === $automaticType ? null : $messageId],
        );
        $updated = [];

        foreach ($rows as $row) {
            $guestId = Type\string()->coerce($row['recipient_id']);
            $address = Type\nullable(Type\string())->coerce($row['address']);
            $noAddress = DeliveryNotSentReason::NoAddress->value === $row['not_sent_reason'];
            $email = Type\nullable(Type\string())->coerce($row['email']);
            $byEmail = NotificationChannel::Email->value === $row['channel'];
            $change = match (true) {
                !$byEmail => $noAddress && null !== $row['mobile'] ? self::PHONE_ADDED : null,
                null === $email => null,
                $noAddress => self::EMAIL_ADDED,
                null !== $address && Str\lowercase($address) !== Str\lowercase($email) => self::EMAIL_CHANGED,
                default => null,
            };

            if (null === $automaticType && $byEmail && $noAddress && true === $row['mobile_added_since'] && false === $row['has_phone_delivery']) {
                $updated[$guestId][] = self::PHONE_ADDED;
            }

            if (null !== $change && !Iter\contains($updated[$guestId] ?? [], $change)) {
                $updated[$guestId][] = $change;
            }
        }

        return $updated;
    }

    /**
     * @param list<NotificationDeliveryStatus> $only
     *
     * @return list<array<string, mixed>>
     */
    public function deliveries(string $type, string|Event $sourceId, bool $addresses, array $only): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT d.recipient_id, g.full_name, d.round, d.status, d.not_sent_reason, d.channel, d.provider_report, d.provider_code, d.provider_reported_at, d.held, d.next_attempt_at, d.last_error, d.address, d.finished_at, d.created_at,
                       (g.mobile IS NULL OR g.mobile_added_at > d.created_at) AS lacked_phone,
                       (g.email IS NULL OR g.email = '') AS lacks_email
                FROM notification_deliveries d
                LEFT JOIN guests g ON g.id = d.recipient_id
                WHERE d.type = :type AND (d.source_id = :source OR d.event_id = :event) AND d.status IN (:only)
                ORDER BY g.full_name NULLS LAST, d.recipient_id, d.created_at, d.id
                SQL,
            [
                'type' => $type,
                'source' => $sourceId instanceof Event ? null : $sourceId,
                'event' => $sourceId instanceof Event ? $sourceId->getId()->toRfc4122() : null,
                'only' => Vec\map($only, static fn (NotificationDeliveryStatus $status): string => $status->value),
            ],
            ['only' => ArrayParameterType::STRING],
        );

        $now = $this->clock->now();

        return Vec\map($rows, static function (array $row) use ($addresses, $now, $sourceId, $type): array {
            [$state, $reason] = self::state($row);
            $channel = Type\string()->coerce($row['channel']);
            $destinationRefused = NotificationChannel::Sms->value === $channel && (
                DeliveryNotSentReason::SmsDestinationUnavailable->value === $reason
                || (self::BOUNCED === $state && '21408' === $row['provider_code'])
            );
            $delivery = [
                'guestId' => Type\string()->coerce($row['recipient_id']),
                'name' => Type\nullable(Type\string())->coerce($row['full_name']),
                'channel' => $channel,
                ...$sourceId instanceof Event && Type\int()->coerce($row['round']) > 0 ? ['recovery' => true] : [],
                'state' => $state,
                ...GuestMessageNotice::NAME === $type && NotificationChannel::Email->value === $channel && DeliveryNotSentReason::NoAddress->value === $reason && true === $row['lacked_phone'] ? ['lackedPhone' => true] : [],
                'reason' => match (true) {
                    $destinationRefused => DeliveryNotSentReason::SmsDestinationUnavailable->value,
                    self::BOUNCED === $state && NotificationChannel::Sms->value === $channel => SmsFailureReason::fromCode(Type\nullable(Type\string())->coerce($row['provider_code']))->value,
                    default => $reason,
                },
                ...$destinationRefused ? [
                    'country' => EventSmsDestinations::country(Type\nullable(Type\string())->coerce($row['address'])),
                    ...true === $row['lacks_email'] ? ['lacksEmail' => true] : [],
                ] : [],
                'held' => DeliveryNotSentReason::WaitedForCredits->value === $row['not_sent_reason'] ? NotificationHold::Credits->value : Type\nullable(Type\string())->coerce($row['held']),
                'waitsForMorning' => self::waitsForMorning($row, $channel, $now),
                'code' => Type\nullable(Type\string())->coerce($row['provider_code']),
                'at' => self::moment($row['provider_reported_at'] ?? $row['finished_at'] ?? $row['created_at']),
            ];

            return $addresses ? [...$delivery, 'address' => Type\nullable(Type\string())->coerce($row['address'])] : $delivery;
        });
    }

    /**
     * How many of these messages' deliveries are in each state the deliveries list shows, in one query (sc-3992).
     *
     * @param list<string>                     $sourceIds
     * @param list<NotificationDeliveryStatus> $only
     *
     * @return array<string, int>
     */
    public function states(string $type, array $sourceIds, array $only): array
    {
        if ([] === $sourceIds) {
            return [];
        }

        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT status, provider_report, channel, not_sent_reason, COUNT(*) AS deliveries
                FROM notification_deliveries
                WHERE type = :type AND source_id IN (:ids) AND status IN (:only)
                GROUP BY status, provider_report, channel, not_sent_reason
                SQL,
            [
                'type' => $type,
                'ids' => $sourceIds,
                'only' => Vec\map($only, static fn (NotificationDeliveryStatus $status): string => $status->value),
            ],
            ['ids' => ArrayParameterType::STRING, 'only' => ArrayParameterType::STRING],
        );

        $states = [];

        foreach ($rows as $row) {
            $state = self::state($row)[0];
            $states[$state] = ($states[$state] ?? 0) + Type\int()->coerce($row['deliveries']);
        }

        return $states;
    }

    /**
     * @param list<string>                     $sourceIds
     * @param list<NotificationDeliveryStatus> $only
     * @param array<string, list<string>>      $told      each message's guests marked as told, by message id
     * @param bool                             $present   only guests still on the event
     *
     * @return array<string, array{reached: int, deliveries: int, sending: bool}>
     */
    public function counts(string $type, array $sourceIds, array $only, array $told = [], bool $present = false): array
    {
        if ([] === $sourceIds) {
            return [];
        }

        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT source_id,
                       COUNT(DISTINCT recipient_id) AS total,
                       ARRAY_TO_STRING(ARRAY_AGG(DISTINCT recipient_id) FILTER (WHERE status = :sent AND provider_report IN (:arrived)), ',') AS reached,
                       COUNT(*) FILTER (WHERE status = :pending AND held IS DISTINCT FROM :credits AND NOT (channel <> :email AND held IS NULL AND last_error IS NULL AND next_attempt_at > :now)) AS queued
                FROM notification_deliveries
                WHERE type = :type AND source_id IN (:ids) AND status IN (:only)
                  AND (NOT :present OR recipient_id IN (SELECT id FROM guests WHERE removed_at IS NULL AND erased_at IS NULL))
                GROUP BY source_id
                SQL,
            [
                'sent' => NotificationDeliveryStatus::Sent->value,
                'arrived' => self::ARRIVED_REPORTS,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'credits' => NotificationHold::Credits->value,
                'email' => NotificationChannel::Email->value,
                'now' => $this->clock->now()->format('Y-m-d H:i:s'),
                'type' => $type,
                'ids' => $sourceIds,
                'only' => Vec\map($only, static fn (NotificationDeliveryStatus $status): string => $status->value),
                'present' => $present,
            ],
            ['ids' => ArrayParameterType::STRING, 'only' => ArrayParameterType::STRING, 'arrived' => ArrayParameterType::STRING, 'present' => ParameterType::BOOLEAN],
        );

        $counts = Dict\from_entries(Vec\map($rows, static fn (array $row): array => [
            Type\string()->coerce($row['source_id']),
            [
                'reached' => Iter\count(Vec\unique([
                    ...Vec\filter(Str\split(Type\nullable(Type\string())->coerce($row['reached']) ?? '', ','), static fn (string $id): bool => '' !== $id),
                    ...$told[Type\string()->coerce($row['source_id'])] ?? [],
                ])),
                'deliveries' => Type\int()->coerce($row['total']),
                'sending' => 0 < Type\int()->coerce($row['queued']),
            ],
        ]));

        foreach ($told as $id => $guests) {
            $counts[$id] ??= ['reached' => Iter\count(Vec\unique($guests)), 'deliveries' => 0, 'sending' => false];
        }

        return $counts;
    }

    /**
     * A queued text or WhatsApp message the credits cover, waiting for 09:00 the guest's time (sc-3946, sc-112821).
     *
     * @param array<string, mixed> $row
     */
    private static function waitsForMorning(array $row, string $channel, DateTimeImmutable $now): bool
    {
        $next = self::moment($row['next_attempt_at']);

        return NotificationDeliveryStatus::Pending->value === $row['status']
            && null === $row['held']
            && null === ($row['last_error'] ?? null)
            && NotificationChannel::Email->value !== $channel
            && null !== $next && new DateTimeImmutable($next) > $now;
    }

    /**
     * Each guest once, however many ways they were told (sc-3966): reached when Delivered, Read or Reported as spam on any channel, or marked as told. Sent alone is not reached: it is in progress for 24 hours, then not confirmed.
     *
     * @param list<array<string, mixed>> $deliveries
     * @param list<string>               $told       guest ids marked as told
     */
    public static function reached(array $deliveries, array $told = []): int
    {
        $arrived = Vec\filter($deliveries, static fn (array $delivery): bool => Iter\contains([self::DELIVERED, self::READ, self::REPORTED_AS_SPAM], $delivery['state']));

        return Iter\count(Vec\unique([...Vec\map($arrived, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId'])), ...$told]));
    }

    /**
     * A delivery held for credits waits on a person, possibly for days, so it is not sending (sc-3932).
     *
     * @param list<array<string, mixed>> $deliveries
     */
    public static function sending(array $deliveries): bool
    {
        return Iter\any($deliveries, static fn (array $delivery): bool => self::QUEUED === $delivery['state'] && NotificationHold::Credits->value !== $delivery['held'] && true !== $delivery['waitsForMorning']);
    }

    /**
     * @param list<string> $ids
     *
     * @return array<string, array{type: string, dueAt: DateTimeImmutable, held: ?string}>
     */
    private function dues(array $ids): array
    {
        if ([] === $ids) {
            return [];
        }

        $rows = $this->connection->fetchAllAssociative(
            'SELECT source_id, type, due_at, held FROM scheduled_notifications WHERE type IN (:types) AND source_id IN (:ids) AND status = :pending',
            ['types' => [GuestMessageDue::COUNTDOWN, GuestMessageDue::LATER], 'ids' => $ids, 'pending' => ScheduledNotificationStatus::Pending->value],
            ['types' => ArrayParameterType::STRING, 'ids' => ArrayParameterType::STRING],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [
            Type\string()->coerce($row['source_id']),
            ['type' => Type\string()->coerce($row['type']), 'dueAt' => new DateTimeImmutable(Type\string()->coerce($row['due_at']), new DateTimeZone('UTC')), 'held' => Type\nullable(Type\string())->coerce($row['held'])],
        ]));
    }

    /** Once a page has shown the countdown, Soirely waits three seconds past its end for a Cancel on its way; until then it goes when due. */
    private function sendsAt(GuestMessage $message, DateTimeImmutable $dueAt): DateTimeImmutable
    {
        return null === $message->getCountdownShownAt() ? $dueAt : GuestMessageSender::countdownEnds($dueAt);
    }

    /**
     * Cancelled and too late are read from the event and the clock, before the worker records them.
     *
     * @param ?array{type: string, dueAt: DateTimeImmutable, held: ?string} $due
     *
     * @return array<string, mixed>
     */
    private function standing(GuestMessage $message, ?array $due): array
    {
        $event = $message->getEvent();
        $now = $this->clock->now();
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
        $finishedAt = $event->getEndedAt() ?? $event->getEndsAt();
        $goesAt = $message->getGoesAt();
        $later = null !== $due && GuestMessageDue::LATER === $due['type'];
        $outcome = $message->getOutcome() ?? match (true) {
            $later && EventPhase::Finished === $phase => GuestMessage::EVENT_FINISHED,
            $later && null !== $goesAt && $now >= $goesAt->add(new DateInterval(GuestMessageDue::TOO_LATE_AFTER)) => GuestMessage::TOO_LATE,
            default => null,
        };
        $state = match (true) {
            null !== $message->getWentAt() => self::SENT,
            GuestMessage::NOBODY_MATCHED === $outcome => self::NOBODY_MATCHED,
            GuestMessage::TOO_LATE === $outcome => self::TOO_LATE,
            null !== $outcome => self::CANCELLED,
            null === $due => self::SENT,
            GuestMessageDue::COUNTDOWN === $due['type'] => self::COUNTDOWN,
            default => self::SCHEDULED,
        };
        $endedAt = $message->getOutcomeAt() ?? (GuestMessage::EVENT_FINISHED === $outcome ? $finishedAt : $goesAt?->add(new DateInterval(GuestMessageDue::TOO_LATE_AFTER)));

        return [
            'state' => $state,
            'goes' => $message->getGoes(),
            'goesAt' => $goesAt?->format(DateTimeInterface::ATOM),
            'sendsAt' => self::COUNTDOWN === $state && null !== $due ? $this->sendsAt($message, $due['dueAt'])->format(DateTimeInterface::ATOM) : null,
            'countdownShownAt' => self::COUNTDOWN === $state ? $message->getCountdownShownAt()?->format(DateTimeInterface::ATOM) : null,
            'wentAt' => $message->getWentAt()?->format(DateTimeInterface::ATOM),
            'paused' => self::SCHEDULED === $state && EventPhase::Paused === $phase,
            'tooLateAfterHours' => GuestMessageDue::TOO_LATE_AFTER_HOURS,
            'cancelledBy' => self::CANCELLED === $state ? $this->formerMember->named($message->getCancelledByName()) : null,
            'reason' => GuestMessage::EVENT_FINISHED === $outcome || GuestMessage::MESSAGES_STOPPED === $outcome ? $outcome : null,
            'endedAt' => Iter\contains([self::CANCELLED, self::TOO_LATE, self::NOBODY_MATCHED], $state) ? $endedAt?->format(DateTimeInterface::ATOM) : null,
            'version' => $message->getVersion(),
            'check' => $message->getWentCheck(),
        ];
    }

    /**
     * @param list<GuestMessage> $messages
     *
     * @return array<string, array{channels: list<string>, toldBy: list<string>}> the channels each message was sent on, email first, and of them those that told anyone: one whose notices waited for credits only once one has been handed over (sc-203693)
     */
    private function channels(array $messages): array
    {
        $changes = Dict\from_entries(Vec\map($messages, static fn (GuestMessage $message): array => [$message->getId()->toRfc4122(), $message->isChange()]));
        // Fan-out writes refusals as failed with a reason and never hands them to the worker.
        $rows = Type\vec(Type\shape(['source_id' => Type\string(), 'channel' => Type\string(), 'accepted' => Type\bool(), 'told' => Type\bool()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT source_id, channel,
                       bool_or(not_sent_reason IS NULL OR claimed_at IS NOT NULL OR status <> :failed) AS accepted,
                       NOT bool_or(waited_for_credits) OR bool_or(status = :sent) AS told
                FROM notification_deliveries
                WHERE type = :type AND source_id IN (:ids) AND round = 0
                GROUP BY source_id, channel
                ORDER BY source_id, channel
                SQL,
            ['type' => GuestMessageNotice::NAME, 'ids' => Vec\keys($changes), 'failed' => NotificationDeliveryStatus::Failed->value, 'sent' => NotificationDeliveryStatus::Sent->value],
            ['ids' => ArrayParameterType::STRING],
        ));
        $channels = [];

        foreach ($rows as $row) {
            if (!$changes[$row['source_id']] || $row['accepted']) {
                $channels[$row['source_id']] ??= ['channels' => [], 'toldBy' => []];
                $channels[$row['source_id']]['channels'][] = $row['channel'];

                if ($row['told']) {
                    $channels[$row['source_id']]['toldBy'][] = $row['channel'];
                }
            }
        }

        return $channels;
    }

    /**
     * @param array<string, ?string>                                        $names      current names for notices sent to one guest
     * @param array<mixed>                                                  $conditions as shown
     * @param list<string>                                                  $channels   the channels it went by; none yet for one still to go
     * @param ?array{type: string, dueAt: DateTimeImmutable, held: ?string} $due
     *
     * @return array<string, mixed>
     */
    private function summary(GuestMessage $message, array $conditions, array $channels, ?array $due, bool $hasRecipients, array $names): array
    {
        $standing = $this->standing($message, $due);
        $wentTo = $message->getWentTo();
        $hadRecipients = null === $wentTo
            ? [] !== $channels
            : [] !== $wentTo;
        $people = $message->isChange() && self::SENT === $standing['state']
            ? (Type\nullable(Type\int())->coerce($message->getWentCheck()['people'] ?? null) ?? (null === $wentTo ? null : Iter\count($wentTo)))
            : null;

        return [
            ...$standing,
            'people' => $people,
            'noRecipientsLeft' => self::SENT === $standing['state'] && $hadRecipients && !$hasRecipients,
            'id' => $message->getId()->toRfc4122(),
            'kind' => $message->getKind()->value,
            'changes' => $message->isChange() ? ChangeLine::kindsOf($message) : null,
            ...($message->isChange() ? ['changeAudience' => $this->changeAudience($message, $names)] : []),
            'subject' => $message->getSubject(),
            'firstLine' => Iter\first(Vec\filter(Vec\map(Str\split($message->getBody(), "\n"), Str\trim(...)), static fn (string $line): bool => '' !== $line)) ?? '',
            'audience' => $message->getAudience(),
            'conditions' => null === $message->getConditions() ? null : $conditions,
            'channels' => [] === $channels && !$message->isChange()
                ? Vec\values(Vec\filter($message->getChannels(), static fn (string $channel): bool => !Iter\contains($message->getDroppedChannels(), $channel)))
                : $channels,
            'sentBy' => $this->formerMember->named($message->getCreatedByName()),
            'sentAt' => $message->getCreatedAt()->format(DateTimeInterface::ATOM),
            'follows' => $message->getFollows()?->getId()->toRfc4122(),
        ];
    }

    /** @return array<string, list<ChangeLine>> */
    private static function changeLines(GuestMessage $message): array
    {
        $byGuest = [];

        foreach (Vec\keys($message->getChangeDetails() ?? []) as $guestId) {
            $byGuest[$guestId] = ChangeLine::toldBy($message, $guestId);
        }

        return $byGuest;
    }

    /** @return list<array{kind: string, guests: ?int, name?: string}> */
    private function changeReceiptItems(GuestMessage $message): array
    {
        $byGuest = self::changeLines($message);
        $items = $this->untoldChanges->itemsWithNames($byGuest);
        $counts = $message->getChangeAudienceCounts();
        $chosen = Vec\unique($message->getChosenGuestIds());
        $complete = Iter\count($chosen) === Iter\count($byGuest)
            && Iter\all($chosen, static fn (string $id): bool => [] !== ($byGuest[$id] ?? []));

        return Vec\map($items, static fn (array $item): array => [
            ...$item,
            'guests' => null === $counts && $complete ? $item['guests'] : ($counts[$item['kind']] ?? null),
        ]);
    }

    /**
     * @param array<string, ?string> $names
     *
     * @return array{kind: ?string, name: ?string, mixed: bool, gone?: true}
     */
    private function changeAudience(GuestMessage $message, array $names): array
    {
        $recipients = Vec\keys($message->getChangeDetails() ?? []);
        $guests = Iter\count($recipients);
        $items = UntoldChanges::items(self::changeLines($message));

        return [
            'kind' => $items[0]['kind'] ?? null,
            'name' => 1 === $guests ? ($names[$recipients[0]] ?? null) : null,
            'mixed' => Iter\any($items, static fn (array $item): bool => $item['guests'] !== $guests || (ChangeLine::LINK === $item['kind'] && 1 < $item['guests'])),
            ...(1 === $guests && !Iter\contains_key($names, $recipients[0]) ? ['gone' => true] : []),
        ];
    }

    /**
     * @param list<GuestMessage> $messages
     *
     * @return array<string, ?string>
     */
    private function changeRecipientNames(array $messages): array
    {
        $ids = [];
        foreach ($messages as $message) {
            $recipients = Vec\keys($message->getChangeDetails() ?? []);
            if (1 === Iter\count($recipients)) {
                $ids[] = $recipients[0];
            }
        }

        if ([] === $ids) {
            return [];
        }

        return Type\dict(Type\string(), Type\nullable(Type\string()))->coerce($this->connection->fetchAllKeyValue(
            'SELECT id::text, full_name FROM guests WHERE id IN (:ids) AND removed_at IS NULL AND erased_at IS NULL',
            ['ids' => Vec\unique($ids)],
            ['ids' => ArrayParameterType::STRING],
        ));
    }

    /**
     * @param array<string, mixed> $row
     *
     * @return array{0: string, 1: ?string}
     */
    public static function state(array $row): array
    {
        $status = NotificationDeliveryStatus::from(Type\string()->coerce($row['status']));
        $report = Type\nullable(Type\string())->coerce($row['provider_report']);

        return match ($status) {
            NotificationDeliveryStatus::Pending => [self::QUEUED, null],
            NotificationDeliveryStatus::Sent => match ($report) {
                MailProviderReport::Complained->value => [self::REPORTED_AS_SPAM, null],
                MailProviderReport::Bounced->value => [self::BOUNCED, null],
                MailProviderReport::Delivered->value => [self::DELIVERED, null],
                MailProviderReport::Read->value => [self::READ, null],
                default => [self::SENT, null],
            },
            NotificationDeliveryStatus::TooLate => [self::NOT_SENT, DeliveryNotSentReason::TooLate->value],
            NotificationDeliveryStatus::Failed => self::failed(Type\string()->coerce($row['channel']), Type\nullable(Type\string())->coerce($row['not_sent_reason'])),
            default => [self::NOT_SENT, Type\nullable(Type\string())->coerce($row['not_sent_reason']) ?? DeliveryNotSentReason::Failed->value],
        };
    }

    /**
     * A text that was tried and failed reads as one its status report failed; one Soirely chose not to send has its reason and reads Not sent (sc-3946).
     *
     * @return array{0: string, 1: ?string}
     */
    private static function failed(string $channel, ?string $notSent): array
    {
        return NotificationChannel::Sms->value === $channel && Iter\contains([null, DeliveryNotSentReason::NoReasonGiven->value], $notSent)
            ? [self::BOUNCED, null]
            : [self::NOT_SENT, $notSent ?? DeliveryNotSentReason::Failed->value];
    }

    public static function moment(mixed $value): ?string
    {
        return null === $value ? null : new DateTimeImmutable(Type\string()->coerce($value))->format(DateTimeInterface::ATOM);
    }
}
