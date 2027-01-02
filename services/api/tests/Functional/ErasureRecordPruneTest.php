<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionRecords;
use App\Deletion\Exception\EntriesUnreadable;
use App\Deletion\KeptEntries;
use App\Domain\Guest\Command\PruneErasureRecordsCommand;
use App\Domain\Guest\Command\ReplayGuestErasuresCommand;
use App\Domain\Guest\TheirData\ErasureRecords;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Storage\ObjectStore;
use App\Tests\Double\RecordingLogger;
use App\Tests\FunctionalTestCase;
use AsyncAws\S3\S3Client;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Vec;
use Psr\Log\LogLevel;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Output\NullOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** In a bucket of its own: an entry that cannot be read would fail every other test that replays the shared one. */
final class ErasureRecordPruneTest extends FunctionalTestCase
{
    private const string NOW = '2026-12-12T03:37:00Z';

    private string $bucket;

    private ObjectStore $objectStore;

    private RecordingLogger $logger;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bucket = 'erasure-records-' . Uuid::v7()->toRfc4122();
        self::service(S3Client::class)->createBucket(['Bucket' => $this->bucket])->resolve();
        $this->objectStore = new ObjectStore(self::service(S3Client::class), $this->bucket, $this->bucket, '');
        $this->logger = new RecordingLogger();
    }

    protected function tearDown(): void
    {
        foreach ($this->objectStore->keptUnder('') as $key) {
            $this->objectStore->discardKept($key);
        }

        self::service(S3Client::class)->deleteBucket(['Bucket' => $this->bucket])->resolve();
        parent::tearDown();
    }

    #[Test]
    public function anEntryIsDiscardedOnceItsErasureIsFortyDaysAgoAndNothingElseIs(): void
    {
        $this->entry('41-days', '2026-11-01T03:37:00Z');
        $this->entry('40-days', '2026-11-02T03:37:00Z');
        $inside = $this->entry('a-second-inside', '2026-11-02T03:37:01Z');
        $kept = $this->entry('39-days', '2026-11-03T03:37:00Z');
        $deletion = DeletionRecords::PREFIX . '41-days.json';
        $this->objectStore->keep($deletion, '{}', 'application/json');

        self::assertSame(Command::SUCCESS, $this->prune($this->objectStore));

        self::assertSame(Vec\sort([$deletion, $inside, $kept]), Vec\sort($this->objectStore->keptUnder('')));
        self::assertSame([], $this->logger->records);
    }

    #[Test]
    public function anEntryThatCannotBeReadStaysAndIsLoggedWithItsKeyWhileTheRestGo(): void
    {
        $notJson = ErasureRecords::PREFIX . 'a-not-json.json';
        $this->objectStore->keep($notJson, 'not json', 'application/json');
        $undated = $this->entry('b-undated', 'no such day');
        $this->entry('c-41-days', '2026-11-01T03:37:00Z');

        self::assertSame(Command::SUCCESS, $this->prune($this->objectStore));

        self::assertSame([$notJson, $undated], Vec\sort($this->objectStore->keptUnder('')));
        self::assertSame([LogLevel::ERROR, LogLevel::ERROR], Vec\map($this->logger->records, static fn (array $record): mixed => $record['level']));
        self::assertStringContainsString($notJson, $this->logger->records[0]['message']);
        self::assertStringContainsString($undated, $this->logger->records[1]['message']);
    }

    #[Test]
    public function aRunThatCannotReachTheBucketFailsAndLogsAnError(): void
    {
        self::assertSame(Command::FAILURE, $this->prune(new ObjectStore(self::service(S3Client::class), 'no-such-bucket', 'no-such-bucket', '')));

        self::assertSame([LogLevel::ERROR], Vec\map($this->logger->records, static fn (array $record): mixed => $record['level']));
    }

    #[Test]
    public function aRestoreReplaysEachEntryYoungerThanFortyDaysAndNoneOlder(): void
    {
        $this->entry('40-days', '2026-11-02T03:37:00Z', 'too-old');
        $this->entry('39-days', '2026-11-03T03:37:00Z', 'young-enough');

        $guests = Vec\map($this->records($this->objectStore)->kept(), static fn (array $record): array => $record['guests']);

        self::assertSame([['young-enough']], $guests);
        self::assertSame(2, Iter\count($this->objectStore->keptUnder(ErasureRecords::PREFIX)));
    }

    #[Test]
    public function aReplayReadsEveryEntryFirstAndNamesEachOneItCannotRead(): void
    {
        $this->entry('a-readable', '2026-12-01T03:37:00Z');
        $notJson = ErasureRecords::PREFIX . 'b-not-json.json';
        $this->objectStore->keep($notJson, 'not json', 'application/json');
        $noErasedAt = ErasureRecords::PREFIX . 'c-no-erased-at.json';
        $this->objectStore->keep($noErasedAt, Json\encode(['guests' => ['a-guest'], 'events' => []]), 'application/json');
        $undated = $this->entry('d-undated', 'no such day');

        try {
            $this->records($this->objectStore)->kept();
            self::fail('The replay read past entries it could not read.');
        } catch (EntriesUnreadable $e) {
            self::assertSame([$notJson, $noErasedAt, $undated], $e->keys);
        }

        self::assertSame([LogLevel::ERROR, LogLevel::ERROR, LogLevel::ERROR], Vec\map($this->logger->records, static fn (array $record): mixed => $record['level']));
        self::assertStringContainsString($notJson, $this->logger->records[0]['message']);
        self::assertStringContainsString($noErasedAt, $this->logger->records[1]['message']);
        self::assertStringContainsString($undated, $this->logger->records[2]['message']);
    }

    #[Test]
    public function theReplayCommandExitsNonZeroAndNamesTheEntry(): void
    {
        $undated = $this->entry('undated', 'no such day');
        self::getContainer()->set(ErasureRecords::class, $this->records($this->objectStore));
        $output = new BufferedOutput();

        $exit = (new ReplayGuestErasuresCommand(self::service(GuestErasures::class)))(new SymfonyStyle(new ArrayInput([]), $output));

        self::assertSame(Command::FAILURE, $exit);
        self::assertStringContainsString($undated, $output->fetch());
    }

    private function entry(string $name, string $erasedAt, string $guest = 'a-guest'): string
    {
        $key = ErasureRecords::PREFIX . $name . '.json';
        $this->objectStore->keep($key, Json\encode(['erasedAt' => $erasedAt, 'guests' => [$guest], 'events' => []]), 'application/json');

        return $key;
    }

    private function records(ObjectStore $store): ErasureRecords
    {
        return new ErasureRecords($store, new MockClock(self::NOW), new KeptEntries($store, $this->logger));
    }

    private function prune(ObjectStore $store): int
    {
        return (new PruneErasureRecordsCommand($this->records($store), $this->logger))(new SymfonyStyle(new ArrayInput([]), new NullOutput()));
    }
}
