<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionReplay;
use App\Deletion\Pruner;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Guest\TheirData\TheirDataExports;
use App\Domain\Organisation\AuditLog\AuditExports;
use App\Domain\Organisation\Export\Model\PrunedFiles;
use App\Domain\Organisation\Export\OrganisationExports;
use App\Domain\Organisation\Export\PreparedExportPruner;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditExport;
use App\Entity\GuestDataExport;
use App\Entity\Organisation;
use App\Entity\OrganisationExport;
use App\Entity\User;
use App\Enum\AuditExportStatus;
use App\Enum\ErrorCode;
use App\Enum\OrganisationExportStatus;
use App\Enum\Plan;
use App\Repository\AuditExportRepository;
use App\Repository\GuestDataExportRepository;
use App\Repository\OrganisationExportRepository;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Double\S3ClientFailingOnCue;
use App\Tests\Traits\OnboardsAccounts;
use AsyncAws\Core\Configuration;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Mime\Email;
use Symfony\Component\Uid\Uuid;

/** Its own versioned bucket: a prune deletes whatever no row in its database names, which in the shared one is every other test's files. */
final class PreparedExportPruneTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    private const string AT = '2026-10-17T13:20:00+00:00';

    private const string DAY_LATER = '2026-10-18T13:20:00+00:00';

    private string $bucket;

    private S3ClientFailingOnCue $s3;

    private ObjectStore $store;

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $env = static fn (string $name): string => Type\string()->coerce($_SERVER[$name]);
        $this->bucket = 'prune-test-' . Uuid::v4()->toRfc4122();
        $this->s3 = new S3ClientFailingOnCue(Configuration::create([
            'endpoint' => $env('STORAGE_ENDPOINT'),
            'region' => $env('STORAGE_REGION'),
            'accessKeyId' => $env('STORAGE_KEY'),
            'accessKeySecret' => $env('STORAGE_SECRET'),
            'pathStyleEndpoint' => 'true',
        ]));
        $this->s3->createBucket(['Bucket' => $this->bucket])->resolve();
        $this->s3->putBucketVersioning(['Bucket' => $this->bucket, 'VersioningConfiguration' => ['Status' => 'Enabled']])->resolve();
        $this->store = new ObjectStore($this->s3, $this->bucket, $env('STORAGE_BUCKET_PUBLIC'), $env('STORAGE_PUBLIC_ENDPOINT'));
        self::getContainer()->set(ObjectStore::class, $this->store);

        self::mockTime(new DateTimeImmutable(self::AT));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', 'a decent passphrase')->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::service(PlanChanger::class)->change($this->organisation, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
    }

    protected function tearDown(): void
    {
        $this->s3->refusing = false;
        $stored = $this->s3->listObjectVersions(['Bucket' => $this->bucket]);

        foreach ($stored->getVersions() as $version) {
            $this->s3->deleteObject(['Bucket' => $this->bucket, 'Key' => (string) $version->getKey(), 'VersionId' => $version->getVersionId()])->resolve();
        }

        foreach ($stored->getDeleteMarkers() as $marker) {
            $this->s3->deleteObject(['Bucket' => $this->bucket, 'Key' => (string) $marker->getKey(), 'VersionId' => $marker->getVersionId()])->resolve();
        }

        $this->s3->deleteBucket(['Bucket' => $this->bucket])->resolve();
        parent::tearDown();
    }

    #[Test]
    public function anAuditExportStaysThroughItsDownloadsForADayAndGoesAtTheFirstPruneAfter(): void
    {
        $export = $this->readyAudit();

        $this->downloadAudit($export);
        self::assertResponseStatusCodeSame(200);
        self::mockTime(new DateTimeImmutable('2026-10-18T13:19:59+00:00'));
        self::assertEquals(new PrunedFiles(kept: 1), $this->pruner()->auditExports());
        $this->downloadAudit($export);
        self::assertResponseStatusCodeSame(200);

        self::mockTime(new DateTimeImmutable(self::DAY_LATER));
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->auditExports());
        self::assertSame([], $this->store->keptUnder(AuditExports::PREFIX));
        $this->downloadAudit($export);
        $this->assertRefused(ErrorCode::ExportExpired);
    }

    #[Test]
    public function anArchiveDownloadsWholeAndIsGoneOnceItHas(): void
    {
        $export = $this->readyArchive();
        $kept = $this->store->readKept((string) $export->getFileKey());

        $this->downloadArchive($export);

        self::assertResponseStatusCodeSame(200);
        self::assertSame($kept, $this->client->getInternalResponse()->getContent());
        self::assertSame([], $this->store->keptUnder(OrganisationExports::PREFIX));
        $this->downloadArchive($export);
        $this->assertRefused(ErrorCode::ExportUsed);
    }

    #[Test]
    public function aStoreThatFailsIsAnErrorAndLeavesTheLinkUsable(): void
    {
        $archive = $this->readyArchive();
        $audit = $this->readyAudit();
        $this->s3->unreachable = true;

        $this->downloadArchive($archive);
        self::assertResponseStatusCodeSame(503);
        $this->downloadAudit($audit);
        self::assertResponseStatusCodeSame(503);

        $this->s3->unreachable = false;
        $kept = $this->store->readKept((string) $archive->getFileKey());
        $this->downloadArchive($archive);
        self::assertResponseStatusCodeSame(200);
        self::assertResponseHeaderSame('Content-Length', (string) Str\Byte\length($kept));
        self::assertSame($kept, $this->client->getInternalResponse()->getContent());
        $this->downloadAudit($audit);
        self::assertResponseStatusCodeSame(200);
    }

    #[Test]
    public function anUnusedArchiveGoesAtTheFirstPruneADayAfterItWasReady(): void
    {
        $export = $this->readyArchive();

        self::mockTime(new DateTimeImmutable('2026-10-18T13:19:59+00:00'));
        self::assertEquals(new PrunedFiles(kept: 1), $this->pruner()->organisationExports());
        self::mockTime(new DateTimeImmutable(self::DAY_LATER));
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->organisationExports());

        self::assertSame([], $this->store->keptUnder(OrganisationExports::PREFIX));
        $this->downloadArchive($export);
        $this->assertRefused(ErrorCode::ExportExpired);
    }

    #[Test]
    public function aRefusedDeletionIsTriedAgainByEachPruneWhileTheLinkStaysRefused(): void
    {
        $export = $this->readyArchive();
        $audit = $this->readyAudit();
        $this->s3->refusing = true;

        $this->downloadArchive($export);
        self::assertResponseStatusCodeSame(200);
        self::assertEquals(new PrunedFiles(refused: 1), $this->pruner()->organisationExports());
        $this->downloadArchive($export);
        $this->assertRefused(ErrorCode::ExportUsed);

        self::mockTime(new DateTimeImmutable(self::DAY_LATER));
        self::assertEquals(new PrunedFiles(refused: 1), $this->pruner()->auditExports());
        $this->downloadAudit($audit);
        $this->assertRefused(ErrorCode::ExportExpired);

        $this->s3->refusing = false;
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->organisationExports());
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->auditExports());
        $this->store->discardKept((string) $export->getFileKey());
        self::assertEquals([new PrunedFiles(), new PrunedFiles()], [$this->pruner()->organisationExports(), $this->pruner()->auditExports()]);
    }

    #[Test]
    public function aFileWrittenByATryThatStoppedGoesOnceALaterTryTakesOverAndTheRetrysStays(): void
    {
        $archive = new OrganisationExport($this->organisation, $this->owner, new DateTimeImmutable(self::AT));
        $archive->attempting(new DateTimeImmutable(self::AT));
        self::em()->persist($archive);
        self::em()->flush();
        $audit = $this->preparingAudit(1);
        $this->store->keep($this->archiveKey($archive, 1), 'a stopped try', 'application/zip');
        $this->store->keep($this->auditKey($audit, 1), 'a stopped try', 'text/csv');
        self::assertEquals([new PrunedFiles(kept: 1), new PrunedFiles(kept: 1)], [$this->pruner()->organisationExports(), $this->pruner()->auditExports()], 'a try not yet given up may still finish');

        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        self::service(OrganisationExports::class)->prepareDue();
        self::service(AuditExports::class)->prepareDue();

        self::assertEquals([new PrunedFiles(deleted: 1, kept: 1), new PrunedFiles(deleted: 1, kept: 1)], [$this->pruner()->organisationExports(), $this->pruner()->auditExports()]);
        self::assertSame([$this->archiveKey($archive, 2)], $this->store->keptUnder(OrganisationExports::PREFIX));
        self::assertSame([$this->auditKey($audit, 2)], $this->store->keptUnder(AuditExports::PREFIX));
        $this->downloadArchive($archive);
        self::assertResponseStatusCodeSame(200);
    }

    #[Test]
    public function aTryALaterOneTookOverFromCannotTurnReadyOnAFileThePruneMayHaveDeleted(): void
    {
        $archive = new OrganisationExport($this->organisation, $this->owner, new DateTimeImmutable(self::AT));
        $archive->attempting(new DateTimeImmutable(self::AT));
        $archive->attempting(new DateTimeImmutable(self::AT));
        self::em()->persist($archive);
        self::em()->flush();
        $audit = $this->preparingAudit(2);
        $now = new DateTimeImmutable(self::AT);

        self::assertFalse(self::service(OrganisationExportRepository::class)->claimReady($archive, 1, $this->archiveKey($archive, 1), $now));
        self::assertFalse(self::service(AuditExportRepository::class)->claimReady($audit, 1, $this->auditKey($audit, 1), $now));
        self::assertSame([OrganisationExportStatus::Preparing, AuditExportStatus::Preparing], [$archive->getStatus(), $audit->getStatus()]);
        self::assertTrue(self::service(OrganisationExportRepository::class)->claimReady($archive, 2, $this->archiveKey($archive, 2), $now));
        self::assertTrue(self::service(AuditExportRepository::class)->claimReady($audit, 2, $this->auditKey($audit, 2), $now));
    }

    #[Test]
    public function aFileOfAFailedExportOrOfNoExportGoes(): void
    {
        $audit = $this->preparingAudit(AuditExport::MOST_ATTEMPTS);
        self::service(AuditExportRepository::class)->claimFailed($audit, new DateTimeImmutable(self::AT));
        $this->store->keep($this->auditKey($audit, AuditExport::MOST_ATTEMPTS), 'its last try', 'text/csv');
        $this->store->keep(Str\format('%s%s/%s-1.zip', OrganisationExports::PREFIX, Uuid::v7()->toRfc4122(), Uuid::v7()->toRfc4122()), 'made after the backup', 'application/zip');

        self::assertEquals([new PrunedFiles(deleted: 1), new PrunedFiles(deleted: 1)], [$this->pruner()->organisationExports(), $this->pruner()->auditExports()]);
    }

    #[Test]
    public function aDownloadUnderWayFinishesWholeThoughAPruneDeletesItsFile(): void
    {
        $export = $this->preparingAudit(1);
        $key = $this->auditKey($export, 1);
        $size = 64 * 1024 * 1024;
        $this->store->keep($key, Str\repeat('x', $size), 'text/csv');
        self::service(AuditExportRepository::class)->claimReady($export, 1, $key, new DateTimeImmutable(self::AT));
        $fetched = $this->store->fetchKept($key);
        self::mockTime(new DateTimeImmutable(self::DAY_LATER));

        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->auditExports());

        self::assertSame($size, Str\Byte\length((string) \stream_get_contents($fetched)));
    }

    #[Test]
    public function anArchiveUsedAfterTheBackupIsUsedAgainInTheRestoredDatabaseAndItsLeftoverFileGoes(): void
    {
        $export = $this->readyArchive();
        $this->s3->refusing = true;
        $this->downloadArchive($export);
        self::assertResponseStatusCodeSame(200);
        $this->s3->refusing = false;
        self::em()->getConnection()->executeStatement('UPDATE organisation_exports SET downloaded_at = NULL');
        self::em()->clear();

        self::service(DeletionReplay::class)->run();

        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->organisationExports());
        $this->downloadArchive($export);
        $this->assertRefused(ErrorCode::ExportUsed);
    }

    #[Test]
    public function anArchiveStillPreparingInTheBackupAndUsedSinceStaysUsedThroughEachRestoreAndAnotherFinishes(): void
    {
        $other = self::service(OrganisationFounder::class)->found($this->owner, 'Zuri Weddings', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $used = $this->readyArchive();
        $this->downloadArchive($used);
        self::assertResponseStatusCodeSame(200);
        $unrelated = new OrganisationExport($other, $this->owner, new DateTimeImmutable(self::AT));
        self::em()->persist($unrelated);
        self::em()->flush();
        $usedId = $used->getId()->toRfc4122();
        $unrelatedId = $unrelated->getId()->toRfc4122();

        foreach (['2026-10-17T14:20:00+00:00', '2026-10-17T15:20:00+00:00'] as $restoredAt) {
            self::mockTime(new DateTimeImmutable($restoredAt));
            self::em()->getConnection()->executeStatement(
                "UPDATE organisation_exports SET status = 'preparing', attempts = 1, attempted_at = :at, archive_key = NULL, ready_at = NULL, downloaded_at = NULL",
                ['at' => '2026-10-17 13:20:00'],
            );
            self::em()->clear();

            self::service(DeletionReplay::class)->run();

            $this->download('/export/' . $usedId);
            $this->assertRefused(ErrorCode::ExportUsed);
            self::assertSame('used', $this->shownState());
            $emailed = $this->exportMails();

            self::assertSame(1, self::service(OrganisationExports::class)->prepareDue());

            self::assertSame(['Your export of Zuri Weddings is ready'], Vec\values(Dict\drop($this->exportMails(), Iter\count($emailed))));
            self::assertSame([], $this->store->keptUnder(OrganisationExports::PREFIX . $this->organisation->getId()->toRfc4122() . '/'));
            $this->download('/export/' . $usedId);
            $this->assertRefused(ErrorCode::ExportUsed);
        }

        self::assertEquals(new PrunedFiles(kept: 1), $this->pruner()->organisationExports());
        $this->download('/export/' . $unrelatedId, $other);
        self::assertResponseStatusCodeSame(200);
        $this->download('/export/' . $unrelatedId, $other);
        $this->assertRefused(ErrorCode::ExportUsed);
    }

    #[Test]
    public function aLiveLinkWhoseFileIsGoneIsRefusedAsExpiredThoughAnOldVersionIsStillStored(): void
    {
        $archive = $this->readyArchive();
        $audit = $this->readyAudit();

        foreach ([$archive->getFileKey(), $audit->getFileKey()] as $key) {
            $this->store->discardKept((string) $key);
            self::assertCount(1, Vec\values($this->s3->listObjectVersions(['Bucket' => $this->bucket, 'Prefix' => (string) $key])->getVersions()));
        }

        $this->downloadArchive($archive);
        $this->assertRefused(ErrorCode::ExportExpired);
        $this->downloadAudit($audit);
        $this->assertRefused(ErrorCode::ExportExpired);
    }

    #[Test]
    public function aRunSaysWhatItDidForEachKindAndAnEmptyOneSucceeds(): void
    {
        $command = $this->command();

        self::assertSame(0, $command->execute([]));
        self::assertSame("Audit log exports (audit-exports/): deleted 0 files, kept 0, refused 0.\nOrganisation exports (organisation-exports/): deleted 0 files, kept 0, refused 0.\nGuest data exports (guest-data-exports/): deleted 0 files, kept 0, refused 0.\n", $command->getDisplay(true));

        $this->readyArchive();
        $this->store->keep(AuditExports::PREFIX . 'stray', 'x', 'text/csv');
        $this->store->keep(TheirDataExports::PREFIX . 'stray', 'x', 'application/zip');
        self::assertSame(0, $command->execute([]));
        self::assertSame("Audit log exports (audit-exports/): deleted 1 files, kept 0, refused 0.\nOrganisation exports (organisation-exports/): deleted 0 files, kept 1, refused 0.\nGuest data exports (guest-data-exports/): deleted 1 files, kept 0, refused 0.\n", $command->getDisplay(true));
    }

    #[Test]
    public function aGuestDataFileNoExportNamesGoesAndTheLiveOneAndOtherPrefixesStay(): void
    {
        $live = $this->readyGuestData($this->guest());
        $orphan = Str\format('%s%s/%s-1.zip', TheirDataExports::PREFIX, $this->organisation->getId()->toRfc4122(), Uuid::v7()->toRfc4122());
        $other = OrganisationExports::PREFIX . 'other-1.zip';
        $this->store->keep($orphan, 'made after the backup', 'application/zip');
        $this->store->keep($other, 'another prefix', 'application/zip');

        self::assertEquals(new PrunedFiles(deleted: 1, kept: 1), $this->pruner()->guestDataExports());

        self::assertSame([$live->getFileKey()], $this->store->keptUnder(TheirDataExports::PREFIX));
        self::assertSame([$other], $this->store->keptUnder(OrganisationExports::PREFIX));
        $this->downloadGuestData($live);
        self::assertResponseStatusCodeSame(200);
    }

    #[Test]
    public function aGuestDataExportAskedForAfterTheBackupIsRefusedAndItsFileGoes(): void
    {
        $export = $this->readyGuestData($this->guest());
        self::em()->getConnection()->executeStatement('DELETE FROM guest_data_exports');
        self::em()->clear();

        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(404);
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->guestDataExports());

        self::assertSame([], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(404);
    }

    #[Test]
    public function aGuestDataFileWrittenButNotYetReadyStaysAndItsExportCompletes(): void
    {
        $export = $this->preparingGuestData();
        $key = $this->guestDataKey($export, 1);
        $this->store->keep($key, 'written, not yet ready', 'application/zip');

        self::assertEquals(new PrunedFiles(kept: 1), $this->pruner()->guestDataExports());

        self::assertTrue(self::service(GuestDataExportRepository::class)->claimReady($export, 1, $key, new DateTimeImmutable(self::AT)));
        self::assertEquals(new PrunedFiles(kept: 1), $this->pruner()->guestDataExports());
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(200);
        self::assertSame('written, not yet ready', $this->client->getInternalResponse()->getContent());
    }

    #[Test]
    public function aStoppedGuestDataTrysFileGoesOnceARetrySucceedsAndTheRetrysStays(): void
    {
        $export = $this->preparingGuestData();
        $this->store->keep($this->guestDataKey($export, 1), 'a stopped try', 'application/zip');

        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        self::service(TheirDataExports::class)->prepareDue();

        self::assertEquals(new PrunedFiles(deleted: 1, kept: 1), $this->pruner()->guestDataExports());
        self::assertSame([$this->guestDataKey($export, 2)], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(200);
    }

    #[Test]
    public function aGuestDataTryALaterOneTookOverFromCannotTurnReady(): void
    {
        $export = $this->preparingGuestData(2);
        $now = new DateTimeImmutable(self::AT);

        self::assertFalse(self::service(GuestDataExportRepository::class)->claimReady($export, 1, $this->guestDataKey($export, 1), $now));
        self::assertSame(OrganisationExportStatus::Preparing, $export->getStatus());
        self::assertTrue(self::service(GuestDataExportRepository::class)->claimReady($export, 2, $this->guestDataKey($export, 2), $now));
    }

    /** @return iterable<string, array{string, ErrorCode}> */
    public static function endings(): iterable
    {
        yield 'used' => ['use', ErrorCode::ExportUsed];
        yield 'past its 24 hours' => ['expiry', ErrorCode::ExportExpired];
        yield 'a covered guest erased' => ['erasure', ErrorCode::ExportUsed];
    }

    #[Test]
    #[DataProvider('endings')]
    public function anEndedGuestDataFileTheStoreWouldNotDeleteGoesOnALaterPruneWhileItsLinkStaysRefused(string $ending, ErrorCode $refusal): void
    {
        $guest = $this->guest();
        $export = $this->readyGuestData($guest);
        $this->s3->refusing = true;

        if ('use' === $ending) {
            $this->downloadGuestData($export);
            self::assertResponseStatusCodeSame(200);
        } elseif ('expiry' === $ending) {
            self::mockTime(new DateTimeImmutable(self::DAY_LATER));
        } else {
            $this->post($this->orgPath() . '/their-data/erasures', ['guest' => $guest, 'records' => [$guest]]);
            self::assertResponseStatusCodeSame(202);
        }

        $this->downloadGuestData($export);
        $this->assertRefused($refusal);
        self::service(TheirDataExports::class)->prepareDue();
        self::assertEquals(new PrunedFiles(refused: 1), $this->pruner()->guestDataExports());
        self::assertSame([$export->getFileKey()], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->downloadGuestData($export);
        $this->assertRefused($refusal);

        $this->s3->refusing = false;
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->guestDataExports());
        self::assertSame([], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->store->discardKept((string) $export->getFileKey());
        self::assertEquals(new PrunedFiles(), $this->pruner()->guestDataExports());
        $this->downloadGuestData($export);
        $this->assertRefused($refusal);
    }

    #[Test]
    public function aGuestDataFileWrittenForAnExportEndedWhilePreparingGoes(): void
    {
        $export = $this->preparingGuestData();
        $key = $this->guestDataKey($export, 1);
        $now = new DateTimeImmutable(self::AT);
        $this->store->keep($key, 'written as its guest was erased', 'application/zip');

        self::service(GuestDataExportRepository::class)->endCovering($export->getRecordIds(), $now);

        self::assertFalse(self::service(GuestDataExportRepository::class)->claimReady($export, 1, $key, $now));
        self::assertSame(OrganisationExportStatus::Preparing, $export->getStatus());
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->guestDataExports());
        self::assertSame([], $this->store->keptUnder(TheirDataExports::PREFIX));
    }

    /** @return iterable<string, array{bool}> */
    public static function endingsAfterTheBackup(): iterable
    {
        yield 'used' => [false];
        yield 'a covered guest erased' => [true];
    }

    #[Test]
    #[DataProvider('endingsAfterTheBackup')]
    public function aGuestDataExportEndedAfterTheBackupStaysEndedThroughEachRestoreAndALiveOneDownloadsOnce(bool $erased): void
    {
        $guest = $this->guest();
        $export = $this->readyGuestData($guest);
        $live = $this->readyGuestData($this->guest('other@example.com'));
        $this->backUpGuestData();
        $this->s3->refusing = true;

        if ($erased) {
            $this->post($this->orgPath() . '/their-data/erasures', ['guest' => $guest, 'records' => [$guest]]);
            self::assertResponseStatusCodeSame(202);
        } else {
            $this->downloadGuestData($export);
            self::assertResponseStatusCodeSame(200);
        }

        foreach (['first', 'second'] as $restore) {
            $this->restoreGuestData();
            self::assertEquals(new PrunedFiles(kept: 2), $this->pruner()->guestDataExports(), $restore . ' restore: the backup has both live');

            $this->replayRecords();

            $this->downloadGuestData($export);
            $this->assertRefused(ErrorCode::ExportUsed);
            self::assertEquals(new PrunedFiles(kept: 1, refused: 1), $this->pruner()->guestDataExports());
        }

        $this->s3->refusing = false;
        self::assertEquals(new PrunedFiles(deleted: 1, kept: 1), $this->pruner()->guestDataExports());
        self::assertSame([$live->getFileKey()], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->downloadGuestData($export);
        $this->assertRefused(ErrorCode::ExportUsed);

        self::mockTime(new DateTimeImmutable('2026-10-18T13:19:59+00:00'));
        $this->downloadGuestData($live);
        self::assertResponseStatusCodeSame(200);
        $this->downloadGuestData($live);
        $this->assertRefused(ErrorCode::ExportUsed);
    }

    #[Test]
    public function aGuestDataExportStillPreparingInTheBackupAndUsedSinceIsNotPreparedAgain(): void
    {
        $export = $this->preparingGuestData();
        $key = $this->guestDataKey($export, 1);
        $this->store->keep($key, 'finished after the backup', 'application/zip');
        $this->backUpGuestData();
        self::assertTrue(self::service(GuestDataExportRepository::class)->claimReady($export, 1, $key, new DateTimeImmutable(self::AT)));
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(200);
        $this->restoreGuestData();

        $this->replayRecords();
        self::mockTime(new DateTimeImmutable('2026-10-17T13:25:00+00:00'));
        self::service(TheirDataExports::class)->prepareDue();

        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(409);
        self::assertEquals(new PrunedFiles(deleted: 1), $this->pruner()->guestDataExports());
        self::assertSame([], $this->store->keptUnder(TheirDataExports::PREFIX));
    }

    #[Test]
    public function guestDataFilesLeftBeforeTheSweepGoAtItsFirstRunWhateverEndedTheirExports(): void
    {
        $endings = ['downloaded_at = ready_at, ended_at = ready_at', "ready_at = ready_at - INTERVAL '24 hours'", 'ended_at = ready_at'];

        foreach ($endings as $ending) {
            $export = $this->preparingGuestData();
            $key = $this->guestDataKey($export, 1);
            $this->store->keep($key, 'left behind', 'application/zip');
            self::assertTrue(self::service(GuestDataExportRepository::class)->claimReady($export, 1, $key, new DateTimeImmutable(self::AT)));
            self::em()->getConnection()->executeStatement('UPDATE guest_data_exports SET ' . $ending . ' WHERE id = :id', ['id' => $export->getId()->toRfc4122()]);
        }

        $live = $this->readyGuestData($this->guest());
        $command = $this->command();

        self::assertSame(0, $command->execute([]));
        self::assertStringContainsString('Guest data exports (guest-data-exports/): deleted 3 files, kept 1, refused 0.', $command->getDisplay(true));
        self::assertSame([$live->getFileKey()], $this->store->keptUnder(TheirDataExports::PREFIX));
    }

    #[Test]
    public function aGuestDataFileAnOrganisationsPurgeCouldNotDeleteGoesOnALaterRunWhileItsLinkStaysRefused(): void
    {
        $export = $this->readyGuestData($this->guest());
        self::em()->getConnection()->executeStatement('UPDATE organisations SET deleted_at = :at', ['at' => '2026-09-01 00:00:00']);
        self::em()->clear();
        $this->s3->refusing = true;

        self::service(Pruner::class)->prune();

        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM guest_data_exports'));
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(404);
        $command = $this->command();
        self::assertSame(0, $command->execute([]));
        self::assertStringContainsString('Guest data exports (guest-data-exports/): deleted 0 files, kept 0, refused 1.', $command->getDisplay(true));
        self::assertSame([$export->getFileKey()], $this->store->keptUnder(TheirDataExports::PREFIX));

        $this->s3->refusing = false;
        self::assertSame(0, $command->execute([]));
        self::assertStringContainsString('Guest data exports (guest-data-exports/): deleted 1 files, kept 0, refused 0.', $command->getDisplay(true));
        self::assertSame([], $this->store->keptUnder(TheirDataExports::PREFIX));
        $this->downloadGuestData($export);
        self::assertResponseStatusCodeSame(404);
    }

    private function command(): CommandTester
    {
        return new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:prune-prepared-exports'));
    }

    private function pruner(): PreparedExportPruner
    {
        return self::service(PreparedExportPruner::class);
    }

    private function readyArchive(): OrganisationExport
    {
        $export = new OrganisationExport($this->organisation, $this->owner, new DateTimeImmutable(self::AT));
        self::em()->persist($export);
        self::em()->flush();
        self::service(OrganisationExports::class)->prepare($export);
        self::assertSame(OrganisationExportStatus::Ready, $export->getStatus());

        return $export;
    }

    private function readyAudit(): AuditExport
    {
        $export = $this->preparingAudit(0);
        self::service(AuditExports::class)->prepare($export);
        self::assertSame(AuditExportStatus::Ready, $export->getStatus());

        return $export;
    }

    private function preparingAudit(int $attempts): AuditExport
    {
        $export = new AuditExport($this->organisation, $this->owner, new DateTimeImmutable(self::AT), 'csv', [], 0, 'en', 'Africa/Lagos');
        self::em()->persist($export);
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            'UPDATE audit_exports SET attempts = :attempts, worked_at = :at WHERE id = :id',
            ['attempts' => $attempts, 'at' => 0 === $attempts ? null : '2026-10-17 13:20:00', 'id' => $export->getId()->toRfc4122()],
        );
        self::em()->refresh($export);

        return $export;
    }

    private function guest(string $email = 'guest@example.com'): string
    {
        $event = $this->post($this->orgPath() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertResponseStatusCodeSame(201);
        $guest = $this->post('/api/events/' . self::idOf($event, 'event') . '/guests', ['fullName' => 'Synthetic Guest', 'email' => $email, 'mobile' => ['countryCode' => 'NG', 'number' => ''], 'companions' => []]);
        self::assertResponseStatusCodeSame(201);

        return self::idOf($guest, 'guest');
    }

    private function readyGuestData(string $guest): GuestDataExport
    {
        $page = $this->post($this->orgPath() . '/their-data/exports', ['guest' => $guest, 'records' => [$guest]]);
        self::assertResponseStatusCodeSame(202);
        self::em()->clear();
        $export = self::em()->find(GuestDataExport::class, Uuid::fromString(self::idOf($page, 'export'))) ?? self::fail('no export');
        self::assertSame(OrganisationExportStatus::Ready, $export->getStatus());

        return $export;
    }

    private function backUpGuestData(): void
    {
        self::em()->getConnection()->executeStatement('CREATE TEMPORARY TABLE backup_exports ON COMMIT DROP AS SELECT * FROM guest_data_exports');
        self::em()->getConnection()->executeStatement('CREATE TEMPORARY TABLE backup_guests ON COMMIT DROP AS SELECT id, full_name, email, link_token, check_in_code FROM guests');
    }

    private function restoreGuestData(): void
    {
        $db = self::em()->getConnection();
        $db->executeStatement('DELETE FROM guest_data_exports');
        $db->executeStatement('INSERT INTO guest_data_exports SELECT * FROM backup_exports');
        $db->executeStatement('UPDATE guests SET erased_at = NULL, full_name = b.full_name, email = b.email, link_token = b.link_token, check_in_code = b.check_in_code FROM backup_guests b WHERE b.id = guests.id');
        $db->executeStatement('DELETE FROM unsent_deletions');
        self::em()->clear();
    }

    private function replayRecords(): void
    {
        self::service(DeletionReplay::class)->run();
        self::service(GuestErasures::class)->replayKept();
        self::em()->clear();
    }

    private function preparingGuestData(int $attempts = 1): GuestDataExport
    {
        $export = new GuestDataExport($this->organisation, $this->owner, new DateTimeImmutable(self::AT), 'guest:synthetic', [Uuid::v7()->toRfc4122()]);
        self::em()->persist($export);
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            'UPDATE guest_data_exports SET attempts = :attempts, attempted_at = :at WHERE id = :id',
            ['attempts' => $attempts, 'at' => '2026-10-17 13:20:00', 'id' => $export->getId()->toRfc4122()],
        );
        self::em()->refresh($export);

        return $export;
    }

    private function guestDataKey(GuestDataExport $export, int $attempt): string
    {
        return Str\format('%s%s/%s-%d.zip', TheirDataExports::PREFIX, $this->organisation->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);
    }

    private function archiveKey(OrganisationExport $export, int $attempt): string
    {
        return Str\format('%s%s/%s-%d.zip', OrganisationExports::PREFIX, $this->organisation->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);
    }

    private function auditKey(AuditExport $export, int $attempt): string
    {
        return Str\format('%s%s/%s-%d.csv', AuditExports::PREFIX, $this->organisation->getId()->toRfc4122(), $export->getId()->toRfc4122(), $attempt);
    }

    private function downloadArchive(OrganisationExport $export): void
    {
        $this->download('/export/' . $export->getId()->toRfc4122());
    }

    private function downloadAudit(AuditExport $export): void
    {
        $this->download('/audit-log/exports/' . $export->getId()->toRfc4122());
    }

    private function shownState(): mixed
    {
        $this->request('GET', $this->orgPath() . '/export');
        self::assertResponseStatusCodeSame(200);
        $page = Type\shape(['export' => Type\shape(['state' => Type\string()], true)], true);

        return $page->coerce(Json\decode((string) $this->client->getResponse()->getContent()))['export']['state'];
    }

    /** @return list<string> */
    private function exportMails(): array
    {
        $subjects = Vec\map(self::getMailerMessages(), static fn (object $message): string => $message instanceof Email ? (string) $message->getSubject() : '');

        return Vec\filter($subjects, static fn (string $subject): bool => Str\starts_with($subject, 'Your export of'));
    }

    private function downloadGuestData(GuestDataExport $export): void
    {
        $this->download('/their-data/exports/' . $export->getId()->toRfc4122());
    }

    private function download(string $path, ?Organisation $organisation = null): void
    {
        $this->post($this->orgPath($organisation) . $path . '/download');
    }

    private function orgPath(?Organisation $organisation = null): string
    {
        return '/api/orgs/' . ($organisation ?? $this->organisation)->getId()->toRfc4122();
    }

    /** @param array<string, mixed>|null $body */
    private function post(string $path, ?array $body = null): string
    {
        return $this->request('POST', $path, $body);
    }

    /** @param array<string, mixed>|null $body */
    private function request(string $method, string $path, ?array $body = null): string
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($owner),
        ], content: null === $body ? null : Json\encode($body));

        return (string) $this->client->getResponse()->getContent();
    }

    private static function idOf(string $json, string $member): string
    {
        $body = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($json));

        return Type\shape(['id' => Type\string()], true)->coerce($body[$member] ?? null)['id'];
    }

    private function assertRefused(ErrorCode $code): void
    {
        self::assertResponseStatusCodeSame(410);
        $body = Type\shape(['type' => Type\string()], true)->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame($code->type(), $body['type']);
    }
}
