<?php

declare(strict_types=1);

namespace App\Domain\Organisation\MessagesStop;

use App\Audit\Auditor;
use App\Deletion\RestoreWindow;
use App\Domain\Messaging\GuestMessages\GuestMessageDue;
use App\Domain\Messaging\GuestMessages\GuestMessagesChanged;
use App\Domain\Messaging\GuestMessages\GuestMessageSender;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\MessagesStop;
use App\Domain\Messaging\NotificationRegistry;
use App\Domain\Organisation\Deletion\HappeningNow;
use App\Entity\GuestMessage;
use App\Entity\Organisation;
use App\Enum\Actor;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Enum\ScheduledNotificationStatus;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use Symfony\Component\Uid\Uuid;

/** Soirely support stops one organisation's messages under clause 7.4 of its Terms, and lets them go again (sc-156159). What was waiting when it stopped never goes. */
final readonly class MessagesStopper
{
    public const string STOPPED = 'organisation.messages_stopped';

    public const string RESUMED = 'organisation.messages_resumed';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private HappeningNow $happeningNow,
        private NotificationRegistry $notificationRegistry,
        private GuestMessagesChanged $guestMessagesChanged,
        private MessagesStopMailer $messagesStopMailer,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** @throws RuntimeException naming why it was refused, with nothing changed */
    public function stop(string $id, string $agent, string $reason, bool $duringEvent): Organisation
    {
        [$organisation, $agent, $reason] = $this->target($id, $agent, $reason);
        $stoppedAt = $organisation->getMessagesStoppedAt();

        if (null !== $stoppedAt) {
            throw new RuntimeException(Str\format('Its messages were already stopped on %s.', self::inUtc($stoppedAt)));
        }

        $happening = $duringEvent ? null : $this->happeningNow->lastIn($organisation);

        if (null !== $happening) {
            throw new RuntimeException(Str\format('%s is happening now, until %s. Add --during-event only for a risk that cannot wait, never for non-payment (Terms 7.4).', $happening->getName(), self::inUtc($happening->getEndsAt())));
        }

        $at = RestoreWindow::toTheSecond($this->clock->now());
        $events = $this->entityManager->wrapInTransaction(function () use ($organisation, $agent, $reason, $duringEvent, $at): array {
            $this->entityManager->refresh($organisation, LockMode::PESSIMISTIC_WRITE);

            $already = $organisation->getMessagesStoppedAt();

            if (null !== $already) {
                throw new RuntimeException(Str\format('Its messages were already stopped on %s.', self::inUtc($already)));
            }

            $organisation->stopMessages($at);
            $this->auditor->record(self::STOPPED, 'Organisation', $organisation->getId(), Actor::Agent, null, $agent, [
                'messagesStoppedAt' => [null, $at->format(\DATE_ATOM)],
                'reason' => [null, $reason],
                ...($duringEvent ? ['duringEvent' => [null, true]] : []),
            ]);
            $events = $this->catchWaiting($organisation->getId(), $at);
            $this->entityManager->flush();
            $this->messagesStopMailer->sendStopped($organisation, $at);

            return $events;
        });

        foreach (Type\vec(Type\string())->coerce($events) as $eventId) {
            $this->guestMessagesChanged->onEvent($eventId);
        }

        return $organisation;
    }

    /** @throws RuntimeException naming why it was refused, with nothing changed */
    public function resume(string $id, string $agent, string $reason): Organisation
    {
        [$organisation, $agent, $reason] = $this->target($id, $agent, $reason);

        if (null === $organisation->getMessagesStoppedAt()) {
            throw new RuntimeException('Its messages are not stopped.');
        }

        $at = RestoreWindow::toTheSecond($this->clock->now());
        $this->entityManager->wrapInTransaction(function () use ($organisation, $agent, $reason, $at): void {
            $this->entityManager->refresh($organisation, LockMode::PESSIMISTIC_WRITE);
            $stoppedAt = $organisation->getMessagesStoppedAt() ?? throw new RuntimeException('Its messages are not stopped.');
            $organisation->resumeMessages();
            $this->auditor->record(self::RESUMED, 'Organisation', $organisation->getId(), Actor::Agent, null, $agent, [
                'messagesStoppedAt' => [$stoppedAt->format(\DATE_ATOM), null],
                'reason' => [null, $reason],
            ]);
            $this->entityManager->flush();
            $this->messagesStopMailer->sendResumed($organisation, $at);
        });

        return $organisation;
    }

    /** @return array{0: Organisation, 1: non-empty-string, 2: non-empty-string} */
    private function target(string $id, string $agent, string $reason): array
    {
        if (!Uuid::isValid($id)) {
            throw new RuntimeException('That is not an organisation id.');
        }

        $agent = Str\trim($agent);
        $reason = Str\trim($reason);

        if ('' === $agent || '' === $reason) {
            throw new RuntimeException('Name the agent and the reason.');
        }

        $organisation = $this->find(Uuid::fromString($id)) ?? throw new RuntimeException('No organisation has that id.');
        $deletedAt = $organisation->getDeletedAt();

        if (null !== $deletedAt) {
            throw new RuntimeException(Str\format('It was deleted on %s.', self::inUtc($deletedAt)));
        }

        return [$organisation, $agent, $reason];
    }

    /**
     * A host's message in its ten seconds or waiting for its time is cancelled, and every email, text or WhatsApp message waiting for credits, for the morning or for a retry is left to the worker to cancel, so it gives back what was set aside for it.
     *
     * @return list<string> the events whose Messages changed
     */
    private function catchWaiting(Uuid $organisationId, DateTimeImmutable $at): array
    {
        $connection = $this->entityManager->getConnection();
        $messages = $connection->fetchAllAssociative(
            <<<'SQL'
                SELECT m.id, m.event_id
                FROM guest_messages m
                JOIN events e ON e.id = m.event_id
                WHERE e.organisation_id = :organisation AND m.went_at IS NULL AND m.outcome IS NULL
                FOR UPDATE OF m
                SQL,
            ['organisation' => $organisationId->toRfc4122()],
        );

        foreach ($messages as $message) {
            $messageId = Type\string()->coerce($message['id']);
            $connection->executeStatement(
                'UPDATE scheduled_notifications SET status = :cancelled, outcome = :outcome, held = NULL, finished_at = :now, claimed_until = NULL WHERE cancellation_key = :key AND status = :pending AND type IN (:types)',
                [
                    'cancelled' => ScheduledNotificationStatus::Cancelled->value,
                    'outcome' => MessagesStop::OUTCOME,
                    'now' => $at,
                    'key' => GuestMessageSender::dueKey($messageId),
                    'pending' => ScheduledNotificationStatus::Pending->value,
                    'types' => [GuestMessageDue::COUNTDOWN, GuestMessageDue::LATER],
                ],
                ['now' => Types::DATETIME_IMMUTABLE, 'types' => ArrayParameterType::STRING],
            );
            $connection->executeStatement(
                'UPDATE guest_messages SET outcome = :outcome, outcome_at = :now WHERE id = :id',
                ['outcome' => GuestMessage::MESSAGES_STOPPED, 'now' => $at, 'id' => $messageId],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
        }

        $connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET held = :stopped, next_attempt_at = :now
                FROM scheduled_notifications s
                LEFT JOIN events e ON e.id = s.event_id
                WHERE s.id = d.scheduled_notification_id
                  AND COALESCE(s.organisation_id, e.organisation_id) = :organisation
                  AND d.status = :pending
                  AND d.channel IN (:channels)
                  AND d.type IN (:types)
                SQL,
            [
                'stopped' => NotificationHold::MessagesStopped->value,
                'now' => $at,
                'organisation' => $organisationId->toRfc4122(),
                'pending' => NotificationDeliveryStatus::Pending->value,
                'channels' => [NotificationChannel::Email->value, NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
                'types' => $this->stoppableTypes(),
            ],
            ['now' => Types::DATETIME_IMMUTABLE, 'channels' => ArrayParameterType::STRING, 'types' => ArrayParameterType::STRING],
        );

        return Vec\unique(Vec\map($messages, static fn (array $message): string => Type\string()->coerce($message['event_id'])));
    }

    /** @return list<string> */
    private function stoppableTypes(): array
    {
        return Vec\map(
            Vec\filter($this->notificationRegistry->types(), MessagesStop::speaksFor(...)),
            static fn (NotificationTypeInterface $type): string => $type->name(),
        );
    }

    private function find(Uuid $id): ?Organisation
    {
        $filters = $this->entityManager->getFilters();
        $filters->disable('soft_delete');

        try {
            return $this->entityManager->find(Organisation::class, $id);
        } finally {
            $filters->enable('soft_delete');
        }
    }

    private static function inUtc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s') . ' UTC';
    }
}
