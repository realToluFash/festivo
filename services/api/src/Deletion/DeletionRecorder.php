<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Entity\UnsentDeletion;
use App\Enum\RecordedDeletionKind;
use App\Http\AfterResponse;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Writes each deletion a restore must replay in the transaction that makes it, then to the record outside the database, so a store out of reach never refuses a deletion and never loses one. */
final readonly class DeletionRecorder
{
    /** @param Closure(): DeletionRecords $deletionRecords a closure: every deleter is built with this, and few requests reach the store */
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        #[AutowireServiceClosure(DeletionRecords::class)]
        private Closure $deletionRecords,
        private AfterResponse $afterResponse,
        private LoggerInterface $logger,
    ) {
    }

    /** @param non-empty-list<Uuid> $ids flushed by the caller, with the deletion */
    public function deleted(RecordedDeletionKind $kind, array $ids, DateTimeImmutable $at, ?Uuid $by, ?Uuid $removalId = null): void
    {
        $this->record($kind, $ids, $at, false, $by, $removalId);
    }

    /** @param non-empty-list<Uuid> $ids flushed by the caller, with the change that puts them back */
    public function putBack(RecordedDeletionKind $kind, array $ids, DateTimeImmutable $at): void
    {
        $this->record($kind, $ids, $at, true, null, null);
    }

    /** After the response, every five minutes, and by a command that records one, whose process ends with no response. */
    public function sendUnsent(): int
    {
        try {
            return $this->sendAll();
        } catch (Throwable $e) {
            $this->logger->error('A deletion could not be added to the record a restore replays; it is tried again.', ['exception' => $e::class]);

            return 0;
        }
    }

    /** @throws Throwable when the store does not take one, which a restore must not pass over */
    public function sendAll(): int
    {
        $sent = 0;

        foreach ($this->entityManager->getRepository(UnsentDeletion::class)->findBy([], ['id' => 'ASC']) as $deletion) {
            ($this->deletionRecords)()->keep($deletion);
            $this->connection->executeStatement('DELETE FROM unsent_deletions WHERE id = :id', ['id' => $deletion->getId()->toRfc4122()]);
            $this->entityManager->detach($deletion);
            ++$sent;
        }

        return $sent;
    }

    /** @param non-empty-list<Uuid> $ids */
    private function record(RecordedDeletionKind $kind, array $ids, DateTimeImmutable $at, bool $putBack, ?Uuid $by, ?Uuid $removalId): void
    {
        $subjectIds = [];
        foreach ($ids as $id) {
            $subjectIds[] = $id->toRfc4122();
        }

        $this->entityManager->persist(new UnsentDeletion($kind, $subjectIds, $at, $putBack, $by, $removalId));
        $this->afterResponse->defer($this->sendUnsent(...));
    }
}
