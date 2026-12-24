<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Command\PruneDeletionRecordsCommand;
use App\Deletion\Command\ReplayDeletionsCommand;
use App\Deletion\DeletionRecords;
use App\Deletion\DeletionReplay;
use App\Deletion\Exception\EntriesUnreadable;
use App\Deletion\KeptEntries;
use App\Enum\RecordedDeletionKind;
use App\Storage\ObjectStore;
use App\Tests\Double\RecordingLogger;
use App\Tests\FunctionalTestCase;
use AsyncAws\S3\S3Client;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Vec;
use Psr\Log\LogLevel;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** In a bucket of its own: an entry that cannot be read would fail every other test that replays the shared one. */
final class DeletionRecordPruneTest extends FunctionalTestCase
{
    private const string NOW = '2026-12-12T03:37:00Z';

    private string $bucket;

    private ObjectStore $objectStore;

    private RecordingLogger $logger;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bucket = 'deletion-records-' . Uuid::v7()->toRfc4122();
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
    public function anEntryThatCannotBeReadStaysAndIsLoggedWithItsKeyWhileTheRestGo(): void
    {
        $notJson = $this->unreadable();
        $this->entry('b-41-days', '2026-11-01T03:37:00Z');
        $kept = $this->entry('c-39-days', '2026-11-03T03:37:00Z');

        $output = new BufferedOutput();
        $exit = (new PruneDeletionRecordsCommand($this->records()))(new SymfonyStyle(new ArrayInput([]), $output));

        self::assertSame(Command::SUCCESS, $exit);
        self::assertStringContainsString('Discarded 1 recorded deletions.', $output->fetch());
        self::assertSame([$notJson, $kept], Vec\sort($this->objectStore->keptUnder('')));
        self::assertSame([LogLevel::ERROR], $this->levels());
        self::assertStringContainsString($notJson, $this->logger->records[0]['message']);
    }

    #[Test]
    public function aReplayReadsEveryEntryFirstAndNamesEachOneItCannotRead(): void
    {
        $this->entry('a-readable', '2026-12-01T03:37:00Z');
        $notJson = $this->unreadable();
        $unknownKind = $this->entry('c-unknown-kind', '2026-12-01T03:37:00Z', 'no-such-kind');
        $undated = $this->entry('d-undated', 'no such day');

        try {
            $this->records()->latest();
            self::fail('The replay read past entries it could not read.');
        } catch (EntriesUnreadable $e) {
            self::assertSame([$notJson, $unknownKind, $undated], $e->keys);
        }

        self::assertSame([LogLevel::ERROR, LogLevel::ERROR, LogLevel::ERROR], $this->levels());
        self::assertStringContainsString($notJson, $this->logger->records[0]['message']);
        self::assertStringContainsString($unknownKind, $this->logger->records[1]['message']);
        self::assertStringContainsString($undated, $this->logger->records[2]['message']);
    }

    #[Test]
    public function theReplayCommandExitsNonZeroAndNamesTheEntry(): void
    {
        $notJson = $this->unreadable();
        self::getContainer()->set(DeletionRecords::class, $this->records());
        $output = new BufferedOutput();

        $exit = (new ReplayDeletionsCommand(self::service(DeletionReplay::class)))(new SymfonyStyle(new ArrayInput([]), $output));

        self::assertSame(Command::FAILURE, $exit);
        self::assertStringContainsString($notJson, $output->fetch());
    }

    private function unreadable(): string
    {
        $key = DeletionRecords::PREFIX . 'b-not-json.json';
        $this->objectStore->keep($key, 'not json', 'application/json');

        return $key;
    }

    private function entry(string $name, string $at, string $kind = RecordedDeletionKind::Guest->value): string
    {
        $key = DeletionRecords::PREFIX . $name . '.json';
        $this->objectStore->keep($key, Json\encode(['kind' => $kind, 'ids' => [Uuid::v7()->toRfc4122()], 'at' => $at, 'putBack' => false, 'by' => null, 'removal' => null]), 'application/json');

        return $key;
    }

    private function records(): DeletionRecords
    {
        return new DeletionRecords($this->objectStore, new MockClock(self::NOW), new KeptEntries($this->objectStore, $this->logger));
    }

    /** @return list<mixed> */
    private function levels(): array
    {
        return Vec\map($this->logger->records, static fn (array $record): mixed => $record['level']);
    }
}
