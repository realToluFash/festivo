<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\AI\InteractionEraser;
use App\Audit\Auditor;
use App\Domain\Guest\GuestListPublisher;
use App\Domain\Guest\TheirData\Model\RequestStart;
use App\Domain\Menu\Listener\KitchenChangeListener;
use App\Entity\Event;
use App\Entity\GuestErasure;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
use App\Http\AfterResponse;
use App\Repository\GuestDataExportRepository;
use App\Repository\GuestErasureRepository;
use App\Repository\KitchenCopyRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Erase from every event (sc-30193): erases the person, not what happened, so the reply, seat, meal picks, arrival and counts stay. */
final readonly class GuestErasures
{
    public const string ERASED = 'guest.erased';

    public function __construct(
        private TheirDataExports $theirDataExports,
        private GuestErasureRepository $guestErasureRepository,
        private GuestDataExportRepository $guestDataExportRepository,
        private ErasureRecords $erasureRecords,
        private InteractionEraser $interactionEraser,
        private KitchenCopyRepository $kitchenCopyRepository,
        private KitchenChangeListener $kitchenChangeListener,
        private GuestListPublisher $guestListPublisher,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private AfterResponse $afterResponse,
        private LoggerInterface $logger,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<string> $shown */
    public function erase(Organisation $organisation, User $by, RequestStart $start, array $shown): GuestErasure
    {
        $confirmed = $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $start, $shown): array {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $records = $this->theirDataExports->covered($organisation, $start, $shown);
            $now = $this->clock->now();
            $ids = CoveredRecords::ids($records);
            $ended = $this->close($ids, $now);
            $erasure = new GuestErasure($organisation, $by, $now, $ids, CoveredRecords::events($records));
            $this->entityManager->persist($erasure);
            $this->auditor->record(self::ERASED, TheirDataExports::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), TheirDataExports::counted($records));
            $this->entityManager->flush();

            return [$erasure, $ended];
        });
        [$erasure, $ended] = $confirmed;
        $this->theirDataExports->discard($ended);

        $this->afterResponse->defer(fn () => $this->run($erasure));

        return $erasure;
    }

    /**
     * A guest data run (sc-30194): every guest of these events, companions too, erased for those events only, as `erase()` erases them. Nobody asked it, so it records no one.
     *
     * @param list<string> $eventIds
     *
     * @return int how many guests it erased
     */
    public function eraseEvents(Organisation $organisation, array $eventIds, DateTimeImmutable $at): int
    {
        if ([] === $eventIds) {
            return 0;
        }

        [$erasure, $ended] = $this->entityManager->wrapInTransaction(function () use ($organisation, $eventIds, $at): array {
            $ids = Vec\map(
                $this->connection->fetchFirstColumn('SELECT id FROM guests WHERE event_id IN (:events) ORDER BY id', ['events' => $eventIds], ['events' => ArrayParameterType::STRING]),
                static fn (mixed $id): string => (string) $id,
            );
            $ended = $this->close($ids, $this->clock->now());
            $erasure = new GuestErasure($organisation, null, $at, $ids, $eventIds);
            $this->entityManager->persist($erasure);
            $this->entityManager->flush();

            return [$erasure, $ended];
        });
        $this->theirDataExports->discard($ended);
        $this->run($erasure);

        return Iter\count($erasure->getGuestIds());
    }

    public function run(GuestErasure $erasure): bool
    {
        try {
            $this->entityManager->wrapInTransaction(function () use ($erasure): void {
                $erasure->attempting();
                $this->wipe($erasure->getGuestIds(), $erasure->getEventIds());
                $this->erasureRecords->keep($erasure);
                $erasure->finish($this->clock->now());
                $this->entityManager->flush();
            });
        } catch (Throwable $e) {
            $this->logger->error('A guest erasure failed; it is tried again.', ['erasure' => $erasure->getId()->toRfc4122(), 'exception' => $e::class]);

            return false;
        }

        foreach ($erasure->getEventIds() as $eventId) {
            $this->guestListPublisher->publish($this->event($eventId));
        }

        return true;
    }

    public function runDue(): int
    {
        $finished = 0;
        $alertBefore = $this->clock->now()->sub(new DateInterval(GuestErasure::ALERT_AFTER));

        foreach ($this->guestErasureRepository->findUnfinished() as $erasure) {
            if ($this->run($erasure)) {
                ++$finished;
                continue;
            }

            if (!$erasure->isAlerted() && $erasure->getAskedAt() <= $alertBefore) {
                $this->logger->critical(Str\format('A guest erasure confirmed at %s has not finished in 24 hours.', $erasure->getAskedAt()->format(\DATE_ATOM)), ['erasure' => $erasure->getId()->toRfc4122()]);
                $erasure->alerted($this->clock->now());
                $this->entityManager->flush();
            }
        }

        return $finished;
    }

    /** A restore's step only (deploy/restore.sh): every guest the record of erasures names is erased again, should the backup restored predate their erasure. */
    public function replayKept(): int
    {
        $replayed = 0;

        foreach ($this->erasureRecords->kept() as $record) {
            $this->replay($record['guests'], $record['events']);
            ++$replayed;
        }

        return $replayed;
    }

    /**
     * Stops each guest at once: no link, no code, no delivery still to go, no export of theirs left to download.
     *
     * @param list<string> $ids
     *
     * @return list<string> the files of the exports it ended, for `TheirDataExports::discard()`
     */
    private function close(array $ids, DateTimeImmutable $now): array
    {
        $this->connection->executeStatement(
            'UPDATE guests SET erased_at = :now, link_token = NULL, check_in_code = NULL, version = version + 1 WHERE id IN (:ids) AND erased_at IS NULL',
            ['now' => $now, 'ids' => $ids],
            ['now' => Types::DATETIME_IMMUTABLE, 'ids' => ArrayParameterType::STRING],
        );
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries SET status = :cancelled, finished_at = :now
                WHERE recipient_kind = :guest AND recipient_id IN (:ids) AND status = :pending AND (claimed_until IS NULL OR claimed_until < :now)
                SQL,
            ['cancelled' => NotificationDeliveryStatus::Cancelled->value, 'now' => $now, 'guest' => NotificationAudienceKind::Guest->value, 'ids' => $ids, 'pending' => NotificationDeliveryStatus::Pending->value],
            ['now' => Types::DATETIME_IMMUTABLE, 'ids' => ArrayParameterType::STRING],
        );

        return $this->guestDataExportRepository->endCovering($ids, $now);
    }

    /**
     * @param list<string> $guestIds
     * @param list<string> $eventIds
     */
    private function replay(array $guestIds, array $eventIds): void
    {
        $left = $this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT id FROM guests
                WHERE id IN (:ids)
                  AND (erased_at IS NULL OR full_name IS NOT NULL OR email IS NOT NULL OR mobile IS NOT NULL OR link_token IS NOT NULL OR check_in_code IS NOT NULL OR greet_as IS NOT NULL OR needs_note IS NOT NULL)
                SQL,
            ['ids' => $guestIds],
            ['ids' => ArrayParameterType::STRING],
        );

        if ([] === $left) {
            return;
        }

        $this->entityManager->wrapInTransaction(fn () => $this->wipe(Vec\map($left, static fn (mixed $id): string => (string) $id), $eventIds));
    }

    /**
     * @param list<string> $guestIds
     * @param list<string> $eventIds
     */
    private function wipe(array $guestIds, array $eventIds): void
    {
        $now = $this->clock->now();
        $ids = ['ids' => ArrayParameterType::STRING];
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE guests
                SET    erased_at = COALESCE(erased_at, :now), full_name = NULL, name_key = NULL, email = NULL, mobile = NULL, greet_as = NULL, link_token = NULL, check_in_code = NULL,
                       other_allergy = NULL, other_diet = NULL, other_access = NULL, needs_note = NULL, updated_at = :now
                WHERE  id IN (:ids)
                SQL,
            ['now' => $now, 'ids' => $guestIds],
            [...$ids, 'now' => Types::DATETIME_IMMUTABLE],
        );
        $this->connection->executeStatement('DELETE FROM guest_needs WHERE guest_id IN (:ids)', ['ids' => $guestIds], $ids);
        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET address = NULL, last_error = NULL WHERE recipient_kind = :guest AND recipient_id IN (:ids)',
            ['guest' => NotificationAudienceKind::Guest->value, 'ids' => $guestIds],
            $ids,
        );

        foreach ($eventIds as $eventId) {
            $event = $this->event($eventId);
            $this->kitchenCopyRepository->forget($event, $guestIds);
            $this->kitchenChangeListener->mark($event);
            $this->interactionEraser->eraseForEvent(Uuid::fromString($eventId));
        }
    }

    /** A reference, never a query, so a deleted event inside its restore window is reached as a live one is. */
    private function event(string $id): Event
    {
        return Type\instance_of(Event::class)->coerce($this->entityManager->getReference(Event::class, Uuid::fromString($id)));
    }
}
