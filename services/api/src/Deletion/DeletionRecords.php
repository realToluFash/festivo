<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Deletion\Exception\EntriesUnreadable;
use App\Deletion\Model\RecordedDeletion;
use App\Entity\UnsentDeletion;
use App\Enum\RecordedDeletionKind;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The record of deletions (sc-156088), ids and times only, kept outside the database so a restore of an older backup can replay it. */
final readonly class DeletionRecords
{
    public const string PREFIX = 'deletions/';

    /** Longer than any backup lives: the bucket's expiry rounds 35 days up and removes a backup some time after that (sc-30204). */
    public const string KEPT_FOR = 'P40D';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private KeptEntries $keptEntries,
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

    /**
     * @return list<RecordedDeletion> how each thing named stands: every entry still kept, with only the things no later entry names
     *
     * @throws EntriesUnreadable naming every entry it could not read, before any is returned: without one, the latest entry for a thing may be the wrong one
     */
    public function latest(): array
    {
        $before = $this->expiredBefore();
        $named = [];
        $latest = [];

        foreach (Vec\reverse($this->keptEntries->readAll(self::PREFIX, 'deletion', $this->parse(...))) as $entry) {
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

        return $this->keptEntries->discardExpired(self::PREFIX, 'deletion', fn (string $json): bool => $this->parse($json)->happenedAt < $before);
    }

    private function expiredBefore(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(self::KEPT_FOR));
    }

    private function parse(string $json): RecordedDeletion
    {
        $entry = Type\shape([
            'kind' => Type\backed_enum(RecordedDeletionKind::class),
            'ids' => Type\non_empty_vec(Type\string()),
            'at' => Type\string(),
            'putBack' => Type\bool(),
            'by' => Type\nullable(Type\string()),
            'removal' => Type\nullable(Type\string()),
        ])->coerce(Json\decode($json));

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
