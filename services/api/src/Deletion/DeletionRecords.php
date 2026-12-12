<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Deletion\Model\RecordedDeletion;
use App\Entity\UnsentDeletion;
use App\Enum\RecordedDeletionKind;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The record of deletions (sc-156088), ids and times only, kept outside the database so a restore of an older backup can replay it. */
final readonly class DeletionRecords
{
    public const string PREFIX = 'deletions/';

    /** As a guest erasure's entry: backups go 35 days after they are taken (sc-30204), and a day more covers the night's backup still running. */
    public const string KEPT_FOR = 'P36D';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
    ) {
    }

    public function keep(UnsentDeletion $deletion): void
    {
        $this->objectStore->keep(
            self::PREFIX . $deletion->getId()->toRfc4122() . '.json',
            Json\encode([
                'kind' => $deletion->getKind()->value,
                'ids' => $deletion->getSubjectIds(),
                'at' => $deletion->getHappenedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),
                'putBack' => $deletion->isPutBack(),
                'by' => $deletion->getDeletedBy()?->toRfc4122(),
                'removal' => $deletion->getRemovalId()?->toRfc4122(),
            ]),
            'application/json',
        );
    }

    /** @return list<RecordedDeletion> how each thing named stands: every entry still kept, with only the things no later entry names */
    public function latest(): array
    {
        $before = $this->expiredBefore();
        $named = [];
        $latest = [];

        foreach (Vec\reverse(Vec\sort($this->objectStore->keptUnder(self::PREFIX))) as $key) {
            $entry = $this->read($key);

            if ($entry->happenedAt < $before) {
                continue;
            }

            $ids = [];
            foreach ($entry->subjectIds as $id) {
                if (!isset($named[$entry->kind->value][$id])) {
                    $named[$entry->kind->value][$id] = true;
                    $ids[] = $id;
                }
            }

            if ([] !== $ids) {
                $latest[] = new RecordedDeletion($entry->kind, $ids, $entry->happenedAt, $entry->putBack, $entry->deletedBy, $entry->removalId);
            }
        }

        return $latest;
    }

    public function discardExpired(): int
    {
        $before = $this->expiredBefore();
        $expired = Vec\filter($this->objectStore->keptUnder(self::PREFIX), fn (string $key): bool => $this->read($key)->happenedAt < $before);

        foreach ($expired as $key) {
            $this->objectStore->discardKept($key);
        }

        return Iter\count($expired);
    }

    private function expiredBefore(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(self::KEPT_FOR));
    }

    private function read(string $key): RecordedDeletion
    {
        $entry = Type\shape([
            'kind' => Type\backed_enum(RecordedDeletionKind::class),
            'ids' => Type\non_empty_vec(Type\string()),
            'at' => Type\string(),
            'putBack' => Type\bool(),
            'by' => Type\nullable(Type\string()),
            'removal' => Type\nullable(Type\string()),
        ])->coerce(Json\decode($this->objectStore->readKept($key)));

        return new RecordedDeletion(
            $entry['kind'],
            $entry['ids'],
            new DateTimeImmutable($entry['at']),
            $entry['putBack'],
            null === $entry['by'] ? null : Uuid::fromString($entry['by']),
            null === $entry['removal'] ? null : Uuid::fromString($entry['removal']),
        );
    }
}
