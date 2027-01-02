<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\MessagesStop;
use App\Domain\Messaging\Model\Trigger;
use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Enum\ScheduledNotificationStatus;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Locale\FormerMember;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Each locks the due row, so the worker's release waits for it or it sees the release. */
final readonly class ScheduledGuestMessages
{
    public function __construct(
        private Connection $connection,
        private GuestMessageSender $guestMessageSender,
        private ClockInterface $clock,
        private MessagesStop $messagesStop,
        private FormerMember $formerMember,
    ) {
    }

    /** Cancel in the ten seconds; asked again of a Send now already back to its time, it answers yes as the first did. */
    public function stopCountdown(Event $event, GuestMessage $message): void
    {
        $this->connection->transactional(function () use ($event, $message): void {
            $state = $this->locked($event, $message);
            $due = $state['due'];

            // A Send now an earlier Cancel already took back, whose answer the host's page never had (sc-134174).
            if (null === $state['refusal'] && null !== $due && GuestMessageDue::LATER === $due['type']) {
                return;
            }

            if (null === $due || GuestMessageDue::COUNTDOWN !== $due['type']) {
                throw $this->refused($state['refusal']);
            }

            if (GuestMessage::LATER !== $message->getGoes()) {
                $this->connection->executeStatement('DELETE FROM scheduled_notifications WHERE id = :id', ['id' => $due['id']]);

                return;
            }

            // Scheduled again with every channel it was written with, whatever a Send without left out, and priced when it goes.
            $this->connection->executeStatement("UPDATE guest_messages SET dropped_channels = '[]', checked_rates = '[]', countdown_shown_at = NULL, reminders_by_sms = false, reminders_by_whatsapp = false WHERE id = :id", ['id' => $message->getId()->toRfc4122()]);
            $this->moveDue($due['id'], GuestMessageDue::LATER, $state['goesAt'] ?? $this->clock->now());
        });
    }

    /** The host's page shows the countdown (sc-134137): the ten seconds run from the first time Soirely hears so, however long after the press, and a report again never moves them. */
    public function startCountdown(Event $event, GuestMessage $message): DateTimeImmutable
    {
        return $this->connection->transactional(function () use ($event, $message): DateTimeImmutable {
            $state = $this->locked($event, $message);
            $due = $state['due'];

            if (null === $due || GuestMessageDue::COUNTDOWN !== $due['type']) {
                throw $this->refused($state['refusal']);
            }

            if (null !== $state['shownAt']) {
                $dueAt = new DateTimeImmutable(Type\string()->coerce($this->connection->fetchOne('SELECT due_at FROM scheduled_notifications WHERE id = :id', ['id' => $due['id']])), new DateTimeZone('UTC'));

                return GuestMessageSender::countdownEnds($dueAt);
            }

            $now = $this->clock->now();
            $at = GuestMessageSender::shownUntil($now);
            $this->connection->executeStatement(
                'UPDATE guest_messages SET countdown_shown_at = :now WHERE id = :id',
                ['now' => $now, 'id' => $message->getId()->toRfc4122()],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
            $this->moveDue($due['id'], GuestMessageDue::COUNTDOWN, GuestMessageSender::goesAfter($at));

            return $at;
        });
    }

    public function cancel(Event $event, GuestMessage $message, User $by): void
    {
        $this->connection->transactional(function () use ($event, $message, $by): void {
            $due = $this->waiting($event, $message);
            $now = $this->clock->now();
            $this->connection->executeStatement(
                'UPDATE scheduled_notifications SET status = :cancelled, outcome = :outcome, held = NULL, finished_at = :now, claimed_until = NULL WHERE id = :id',
                ['cancelled' => ScheduledNotificationStatus::Cancelled->value, 'outcome' => 'cancelled by a host', 'now' => $now, 'id' => $due],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
            $this->connection->executeStatement(
                'UPDATE guest_messages SET outcome = :outcome, outcome_at = :now, cancelled_by_id = :by, cancelled_by_name = :name, version = version + 1, changed_by_id = :by, changed_by_name = :name WHERE id = :id',
                ['outcome' => GuestMessage::CANCELLED, 'now' => $now, 'by' => $by->getId()->toRfc4122(), 'name' => $by->getName(), 'id' => $message->getId()->toRfc4122()],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
        });
    }

    /**
     * @param list<GuestChannel> $dropped   a Send without on its check (sc-114844): left out when it goes, and put back if the ten seconds are cancelled
     * @param ?DateTimeImmutable $pressedAt when Send now was pressed, on Soirely's clock as the host's page reads it (sc-134137)
     * @param array<string, int> $rates     credits per segment its check showed, by country (sc-148721)
     */
    public function sendNow(Event $event, GuestMessage $message, array $dropped = [], ?DateTimeImmutable $pressedAt = null, array $rates = []): DateTimeImmutable
    {
        return $this->connection->transactional(function () use ($event, $message, $dropped, $pressedAt, $rates): DateTimeImmutable {
            $this->messagesStop->require($event->getOrganisation());
            $due = $this->waiting($event, $message);
            $at = GuestMessageSender::unshownUntil($this->clock->now(), $pressedAt);
            $this->connection->executeStatement('UPDATE guest_messages SET dropped_channels = :dropped, checked_rates = :rates, countdown_shown_at = NULL WHERE id = :id', [
                'dropped' => Json\encode(Vec\map($dropped, static fn (GuestChannel $channel): string => $channel->value)),
                'rates' => Json\encode($rates),
                'id' => $message->getId()->toRfc4122(),
            ]);
            $this->moveDue($due, GuestMessageDue::COUNTDOWN, $at);

            return $at;
        });
    }

    /** Refused as Send now would be: once it has gone, been cancelled or was too late. */
    public function assertScheduled(Event $event, GuestMessage $message): void
    {
        $this->connection->transactional(fn (): string => $this->waiting($event, $message));
    }

    public function edit(Event $event, GuestMessage $message, ?string $ifMatch, ?string $subject, string $body, ?DateTimeImmutable $at, User $by): void
    {
        if (null === $ifMatch || '*' === Str\trim($ifMatch)) {
            throw new ApiException(ErrorCode::PreconditionRequired, 'guest_message.version_required');
        }

        $this->connection->transactional(function () use ($event, $message, $ifMatch, $subject, $body, $at, $by): void {
            $state = $this->locked($event, $message);

            if (null !== $state['refusal']) {
                throw $this->refused($state['refusal']);
            }

            if (!EntityTag::matches($ifMatch, EntityTag::of($state['version']))) {
                throw new ApiException(ErrorCode::PreconditionFailed, 'guest_message.changed_since', members: ['changedBy' => $state['changedBy'], 'version' => $state['version']]);
            }

            $subject = null === $subject ? null : Str\trim($subject);
            $subject = '' === $subject ? null : $subject;
            $body = Str\trim($body);
            $violations = $this->guestMessageSender->contentViolations($subject, $body);
            $later = GuestMessage::LATER === $message->getGoes() && null !== $at && $at->getTimestamp() !== $state['goesAt']?->getTimestamp();

            if ($later) {
                $violations = [...$violations, ...$this->guestMessageSender->laterViolations($event, $at)];
            }

            if ([] !== $violations) {
                throw ApiException::validation($violations);
            }

            $goesAt = $later ? $at : $state['goesAt'];
            $this->connection->executeStatement(
                'UPDATE guest_messages SET subject = :subject, body = :body, goes_at = :goesAt, version = version + 1, changed_by_id = :by, changed_by_name = :name WHERE id = :id',
                ['subject' => $subject, 'body' => $body, 'goesAt' => $goesAt, 'by' => $by->getId()->toRfc4122(), 'name' => $by->getName(), 'id' => $message->getId()->toRfc4122()],
                ['goesAt' => Types::DATETIME_IMMUTABLE],
            );

            $due = $state['due'];

            if ($later && null !== $due && GuestMessageDue::LATER === $due['type']) {
                $this->moveDue($due['id'], GuestMessageDue::LATER, $at);
            }
        });
    }

    /**
     * @return array{due: ?array{id: string, type: string}, goesAt: ?DateTimeImmutable, shownAt: ?string, version: int, changedBy: string, refusal: ?string}
     */
    private function locked(Event $event, GuestMessage $message): array
    {
        $due = $this->connection->fetchAssociative(
            'SELECT id, type FROM scheduled_notifications WHERE cancellation_key = :key AND status = :pending FOR UPDATE',
            ['key' => GuestMessageSender::dueKey($message->getId()->toRfc4122()), 'pending' => ScheduledNotificationStatus::Pending->value],
        );
        $row = $this->connection->fetchAssociative(
            'SELECT went_at, outcome, goes_at, countdown_shown_at, version, changed_by_name, created_by_name FROM guest_messages WHERE id = :id FOR UPDATE',
            ['id' => $message->getId()->toRfc4122()],
        ) ?: throw ApiException::notFound('access.not_found');
        $goesAt = null === $row['goes_at'] ? null : new DateTimeImmutable(Type\string()->coerce($row['goes_at']));
        $outcome = Type\nullable(Type\string())->coerce($row['outcome']);
        $refusal = match (true) {
            null !== $row['went_at'] => GuestMessage::NOW,
            GuestMessage::TOO_LATE === $outcome => GuestMessage::TOO_LATE,
            null !== $outcome => GuestMessage::CANCELLED,
            false === $due => GuestMessage::NOW,
            GuestMessageDue::LATER === $due['type'] && $this->finished($event) => GuestMessage::CANCELLED,
            GuestMessageDue::LATER === $due['type'] && null !== $goesAt && $this->clock->now() >= $goesAt->add(new DateInterval(GuestMessageDue::TOO_LATE_AFTER)) => GuestMessage::TOO_LATE,
            default => null,
        };

        return [
            'due' => false === $due ? null : ['id' => Type\string()->coerce($due['id']), 'type' => Type\string()->coerce($due['type'])],
            'goesAt' => $goesAt,
            'shownAt' => Type\nullable(Type\string())->coerce($row['countdown_shown_at']),
            'version' => Type\int()->coerce($row['version']),
            'changedBy' => $this->formerMember->named(Type\nullable(Type\string())->coerce($row['changed_by_name']) ?? Type\string()->coerce($row['created_by_name'])) ?? '',
            'refusal' => $refusal,
        ];
    }

    /** @return string the due row of a Scheduled message, not in its ten seconds */
    private function waiting(Event $event, GuestMessage $message): string
    {
        $state = $this->locked($event, $message);
        $due = $state['due'];

        if (null !== $state['refusal'] || null === $due || GuestMessageDue::LATER !== $due['type']) {
            throw $this->refused($state['refusal']);
        }

        return $due['id'];
    }

    private function refused(?string $refusal): ApiException
    {
        $refusal ??= GuestMessage::NOW;

        return new ApiException(ErrorCode::Conflict, match ($refusal) {
            GuestMessage::TOO_LATE => 'guest_message.edit_too_late',
            GuestMessage::CANCELLED => 'guest_message.edit_cancelled',
            default => 'guest_message.edit_sent',
        }, members: ['state' => match ($refusal) {
            GuestMessage::TOO_LATE => 'too_late',
            GuestMessage::CANCELLED => 'cancelled',
            default => 'sent',
        }]);
    }

    private function moveDue(string $id, string $type, DateTimeImmutable $at): void
    {
        $sendBy = GuestMessageDue::LATER === $type ? $at->add(new DateInterval(GuestMessageDue::TOO_LATE_AFTER)) : null;
        $this->connection->executeStatement(
            'UPDATE scheduled_notifications SET type = :type, due_at = :at, send_by = :sendBy, trigger = :trigger, held = NULL, claimed_until = NULL WHERE id = :id',
            ['type' => $type, 'at' => $at, 'sendBy' => $sendBy, 'trigger' => Json\encode(Trigger::at($at)->toArray()), 'id' => $id],
            ['at' => Types::DATETIME_IMMUTABLE, 'sendBy' => Types::DATETIME_IMMUTABLE],
        );
    }

    private function finished(Event $event): bool
    {
        return EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now());
    }
}
