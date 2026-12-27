<?php

declare(strict_types=1);

namespace App\Domain\Guest\Import;

use App\Audit\Auditor;
use App\Domain\Guest\Removal\GuestRemovals;
use App\Entity\Event;
use App\Entity\GuestImport;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\GuestSource;
use App\Http\Exception\ApiException;
use App\Repository\GuestImportRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Imports so far (sc-3783): a reverse removes the run's guests still on the list as one removal (sc-3776); those who arrived stay (sc-1454). */
final readonly class GuestImportRuns
{
    public const string REVERSED = 'guests.import_reversed';

    public const string REVERSE_UNDONE = 'guests.import_reverse_undone';

    public const int REVERSIBLE_DAYS = 30;

    public function __construct(
        private GuestImportRepository $guestImportRepository,
        private GuestRemovals $guestRemovals,
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<array<string, mixed>> */
    public function list(Event $event): array
    {
        $left = $this->left($event);

        return Vec\map(
            $this->guestImportRepository->findOfEvent($event),
            fn (GuestImport $run): array => $this->shown($run, $left[$run->getId()->toRfc4122()] ?? ['left' => 0, 'arrived' => 0]),
        );
    }

    /** @return array{removal: string, removed: int, kept: int, run: array<string, mixed>} */
    public function reverse(Event $event, string $runId, User $by): array
    {
        return $this->entityManager->wrapInTransaction(function () use ($event, $runId, $by): array {
            $run = $this->locked($event, $runId);

            if ($run->isReversed()) {
                throw new ApiException(ErrorCode::ImportReversed, 'guest_import.reversed');
            }

            $now = $this->clock->now();

            if ($now >= self::deadline($run)) {
                throw self::notReversible();
            }

            try {
                $removed = $this->guestRemovals->removeTogether($event, $run->getCreated(), $by);
            } catch (ApiException $refused) {
                throw ErrorCode::GuestArrived === $refused->errorCode ? self::notReversible() : $refused;
            }

            $removal = $removed->removalId ?? throw self::notReversible();
            $kept = Iter\count($removed->stayed);
            $run->setReversedAt($now);
            $run->setReversedBy($by);
            $run->setRemovalId(Uuid::fromString($removal));
            $run->setRemoved($removed->guests);
            $run->setKeptArrived($kept);
            $this->auditor->record(self::REVERSED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'file' => [null, $run->getFileName()],
                'removed' => [null, $removed->guests],
                'kept' => [null, $kept],
            ]);
            $this->entityManager->flush();

            return [
                'removal' => $removal,
                'removed' => $removed->guests,
                'kept' => $kept,
                'run' => $this->shown($run, ['left' => 0, 'arrived' => $kept]),
            ];
        });
    }

    /** @return array{restored: int, run: array<string, mixed>} refused 404 for a run not reversed, or once its guests are erased */
    public function undo(Event $event, string $runId, User $by): array
    {
        $restored = 0;
        $run = $this->entityManager->wrapInTransaction(function () use ($event, $runId, $by, &$restored): GuestImport {
            $run = $this->locked($event, $runId);
            $removal = $run->getRemovalId() ?? throw ApiException::notFound('access.not_found');
            $restored = $this->guestRemovals->undoTogether($event, $removal->toRfc4122());
            $run->setReversedAt(null);
            $run->setReversedBy(null);
            $run->setRemovalId(null);
            $run->setRemoved(null);
            $run->setKeptArrived(null);
            $this->auditor->record(self::REVERSE_UNDONE, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'file' => [null, $run->getFileName()],
                'restored' => [null, $restored],
            ]);
            $this->entityManager->flush();

            return $run;
        });

        return [
            'restored' => $restored,
            'run' => $this->shown($run, $this->left($event)[$run->getId()->toRfc4122()] ?? ['left' => 0, 'arrived' => 0]),
        ];
    }

    public static function deadline(GuestImport $run): DateTimeImmutable
    {
        $days = self::daysAfter($run);
        $start = $run->getEvent()->getStartsAt();

        return $start < $days ? $start : $days;
    }

    private static function daysAfter(GuestImport $run): DateTimeImmutable
    {
        return $run->getImportedAt()->modify(Str\format('+%d days', self::REVERSIBLE_DAYS));
    }

    private static function notReversible(): ApiException
    {
        return new ApiException(ErrorCode::ImportNotReversible, 'guest_import.not_reversible');
    }

    private function locked(Event $event, string $runId): GuestImport
    {
        $run = Uuid::isValid($runId) ? $this->guestImportRepository->find(Uuid::fromString($runId)) : null;

        if (null === $run || !$run->getEvent()->getId()->equals($event->getId())) {
            throw ApiException::notFound('access.not_found');
        }

        $this->entityManager->refresh($run, LockMode::PESSIMISTIC_WRITE);

        return $run;
    }

    /**
     * @param array{left: int, arrived: int} $left
     *
     * @return array<string, mixed>
     */
    private function shown(GuestImport $run, array $left): array
    {
        $reversedAt = $run->getReversedAt();

        return [
            'id' => $run->getId()->toRfc4122(),
            'importedAt' => self::utc($run->getImportedAt()),
            'file' => $run->getFileName(),
            'source' => (null === $run->getFileName() ? GuestSource::Pasted : GuestSource::Spreadsheet)->value,
            'read' => $run->getRowsRead(),
            'created' => Iter\count($run->getCreated()),
            'updated' => $run->getUpdated(),
            'fixed' => $run->getFixed(),
            'leftOut' => $run->getLeftOut(),
            'importedBy' => $run->getImportedBy()?->getName(),
            'reversibleUntil' => self::utc(self::deadline($run)),
            'untilStart' => $run->getEvent()->getStartsAt() < self::daysAfter($run),
            'left' => $left['left'],
            'arrived' => $left['arrived'],
            'reversal' => null === $reversedAt ? null : [
                'at' => self::utc($reversedAt),
                'by' => $run->getReversedBy()?->getName(),
                'removal' => $run->getRemovalId()?->toRfc4122(),
                'removed' => $run->getRemoved() ?? 0,
                'kept' => $run->getKeptArrived() ?? 0,
            ],
        ];
    }

    /** @return array<string, array{left: int, arrived: int}> by run */
    private function left(Event $event): array
    {
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'left' => Type\int(), 'arrived' => Type\int()]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
            SELECT r.id::text AS id,
                   COUNT(g.id) FILTER (WHERE NOT g.stays)::int AS left,
                   COUNT(g.id) FILTER (WHERE g.stays)::int AS arrived
            FROM guest_imports r
            LEFT JOIN LATERAL (
                SELECT host.id,
                       host.arrived_at IS NOT NULL
                       OR EXISTS (SELECT 1 FROM guests companion WHERE companion.host_id = host.id AND companion.arrived_at IS NOT NULL) AS stays
                FROM guests host
                WHERE host.id::text IN (SELECT json_array_elements_text(r.created))
                  AND host.event_id = r.event_id
                  AND host.host_id IS NULL
                  AND host.removed_at IS NULL
                  AND host.erased_at IS NULL
            ) g ON TRUE
            WHERE r.event_id = :event
            GROUP BY r.id
            SQL, ['event' => $event->getId()->toRfc4122()]));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [$row['id'], ['left' => $row['left'], 'arrived' => $row['arrived']]]));
    }

    private static function utc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM);
    }
}
