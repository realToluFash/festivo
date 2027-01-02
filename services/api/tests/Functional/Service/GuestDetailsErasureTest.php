<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestDataRetention;
use App\Entity\GuestErasure;
use App\Entity\Organisation;
use App\Enum\NeedKind;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\File;
use Psl\Filesystem;
use Psl\Json;
use ZipArchive;

/** sc-210687: Flagged guests says guest details were erased only once a guest data run has erased the whole event's. */
final class GuestDetailsErasureTest extends ServiceTestCase
{
    private const string MIGRATION = 'DoctrineMigrations\Version20261226100000';

    private const string HEADINGS = "\u{FEFF}Flag,Guests,Served,\"Served an item their allergy rules out\"\r\n";

    private const array FLAGS = [
        ['kind' => 'allergen', 'code' => 'peanuts', 'guests' => 1, 'served' => 0, 'ruledOut' => 0],
        ['kind' => 'diet', 'code' => 'halal', 'guests' => 1, 'served' => 0, 'ruledOut' => null],
    ];

    #[Test]
    public function theFixedRunTakesTheFlagsWithTheStaffNamesAndItsNoticeTakesNeither(): void
    {
        self::em()->persist(new GuestDataRetention($this->organisation(), true));
        $this->night();
        $before = $this->summary();
        self::assertSame([false, false, self::FLAGS], [$before['staffErased'], $before['guestsErased'], $before['flags']]);

        $this->runAt('2028-02-28T01:00:00Z');
        self::assertSame($before, $this->summary());

        $this->runAt('2028-03-06T01:00:00Z');
        $after = $this->summary();
        self::assertSame([true, true, []], [$after['staffErased'], $after['guestsErased'], $after['flags']]);
        self::assertSame([8, self::HEADINGS], $this->flagsFile());
    }

    #[Test]
    public function anEnterpriseRunTakesTheFlagsAloneAndLeavesEveryOtherCard(): void
    {
        $this->night();
        self::service(PlanChanger::class)->change($this->organisation(), Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
        self::service(GuestDataRetentions::class)->retentionOf($this->organisation())?->setPeriod(90);
        self::em()->flush();
        $before = $this->summary();

        $this->runAt('2027-07-01T01:00:00Z');
        self::assertSame($before, $this->summary());

        $this->runAt('2027-07-08T01:00:00Z');
        self::assertSame([...$before, 'guestsErased' => true, 'flags' => []], $this->summary());
        self::assertFalse($before['staffErased']);
        self::assertSame([8, self::HEADINGS], $this->flagsFile());
    }

    #[Test]
    public function aRunStillErasingLeavesTheFlagsUntilItHasFinished(): void
    {
        $this->night();
        self::service(GuestErasures::class)->closeEvents($this->organisation(), [$this->eventId()], new DateTimeImmutable('2028-03-06T01:00:00Z'));
        self::em()->flush();

        $during = $this->summary();
        self::assertSame([false, self::FLAGS], [$during['guestsErased'], $during['flags']]);

        self::assertSame(1, self::service(GuestErasures::class)->runDue());
        $after = $this->summary();
        self::assertSame([true, []], [$after['guestsErased'], $after['flags']]);
    }

    #[Test]
    public function erasingGuestsOnRequestNeverReadsAsTheWholeEventsEvenOnceWhoAskedIsGone(): void
    {
        $this->night();
        $erasure = $this->onRequest(['Adaeze Obi', 'Bola Ade', 'Chidi Eze']);
        self::assertTrue(self::service(GuestErasures::class)->run($erasure));

        $after = $this->summary();
        self::assertSame([false, []], [$after['guestsErased'], $after['flags']]);
    }

    #[Test]
    public function aRestoredBackupReadsAsErasedAgain(): void
    {
        $this->night();
        self::service(GuestErasures::class)->closeEvents($this->organisation(), [$this->eventId()], new DateTimeImmutable('2027-03-06T19:30:00Z'));
        self::em()->flush();
        self::service(GuestErasures::class)->runDue();
        $this->db()->executeStatement('UPDATE events SET guest_details_erased_at = NULL');
        self::assertFalse($this->summary()['guestsErased']);

        self::service(GuestErasures::class)->replayKept();

        self::assertTrue($this->summary()['guestsErased']);
    }

    #[Test]
    public function aRestoredBackupNeverReadsGuestsErasedOnRequestAsTheWholeEvents(): void
    {
        $this->night();
        $erasure = $this->onRequest(['Adaeze Obi']);
        self::mockTime($erasure->getAskedAt());
        self::assertTrue(self::service(GuestErasures::class)->run($erasure));

        self::assertGreaterThanOrEqual(1, self::service(GuestErasures::class)->replayKept());

        $after = $this->summary();
        self::assertSame([false, [self::FLAGS[1]]], [$after['guestsErased'], $after['flags']]);
    }

    #[Test]
    public function theMigrationMarksWhatPastRunsFinishedAndNothingElse(): void
    {
        $ran = $this->eventId();
        $asked = $this->another('Asked');
        $unfinished = $this->another('Unfinished');
        $at = new DateTimeImmutable('2026-12-20T09:00:00Z');
        $later = new DateTimeImmutable('2026-12-21T09:00:00Z');

        foreach ([[$ran, $at, true], [$asked, $later, true], [$unfinished, $at, false]] as [$event, $askedAt, $finished]) {
            $erasure = new GuestErasure($this->organisation(), null, $askedAt, [], [$event]);

            if ($finished) {
                $erasure->finish($askedAt);
            }

            self::em()->persist($erasure);
        }

        self::em()->flush();
        $this->db()->executeStatement(
            <<<'SQL'
                INSERT INTO audit_entries (id, occurred_at, actor_type, subject_type, subject_id, action, changes)
                VALUES (gen_random_uuid(), :at, 'system', 'Organisation', :organisation, 'guest_data.ran', :changes)
                SQL,
            [
                'at' => $at->format('Y-m-d H:i:s'),
                'organisation' => $this->organisation()->getId()->toRfc4122(),
                'changes' => Json\encode(['events' => [null, [$this->another('Staff only'), $unfinished, $ran]], 'eventCount' => [null, 3]]),
            ],
        );
        $this->db()->executeStatement('ALTER TABLE guest_erasures DROP whole_events');
        $this->db()->executeStatement('ALTER TABLE events DROP guest_details_erased_at');

        $this->migrate();

        self::assertSame([[$ran, '2026-12-20 09:00:00']], $this->db()->fetchAllNumeric('SELECT id, guest_details_erased_at FROM events WHERE guest_details_erased_at IS NOT NULL'));
        self::assertEqualsCanonicalizing([$ran, $unfinished], $this->db()->fetchFirstColumn('SELECT event_ids ->> 0 FROM guest_erasures WHERE whole_events'));
    }

    private function night(): void
    {
        $this->flag('Adaeze Obi', NeedKind::Allergen, 'peanuts');
        $this->flag('Bola Ade', NeedKind::Diet, 'halal');
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        self::em()->find(Event::class, $this->event->getId())?->makeLive(new DateTimeImmutable('2027-03-06T12:00:00Z'));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-06T19:30:00Z'));
        $this->post('/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
    }

    private function flag(string $name, NeedKind $kind, string $code): void
    {
        $guest = self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest');
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds([$kind->value => [$code]], [], null), null);
        self::em()->flush();
    }

    /** @param list<string> $names */
    private function onRequest(array $names): GuestErasure
    {
        $ids = [];

        foreach ($names as $name) {
            $ids[] = $this->guests[$name]->getId()->toRfc4122();
        }

        $erasure = new GuestErasure($this->organisation(), null, new DateTimeImmutable('2027-04-01T09:00:00Z'), $ids, [$this->eventId()]);
        self::em()->persist($erasure);
        self::em()->flush();

        return $erasure;
    }

    private function another(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->event->getOrganisation()->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2027-09-06T16:00', 'endsAt' => '2027-09-07T02:00']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return (string) $this->db()->fetchOne('SELECT id FROM events WHERE name = :name', ['name' => $name]);
    }

    private function runAt(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        self::service(GuestDataRetentions::class)->runDue();
        self::em()->clear();
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            $this->db()->executeStatement($query->getStatement());
        }
    }

    private function organisation(): Organisation
    {
        return self::em()->find(Organisation::class, $this->event->getOrganisation()->getId()) ?? self::fail('no organisation');
    }

    private function eventId(): string
    {
        return $this->event->getId()->toRfc4122();
    }

    /** @return array<array-key, mixed> */
    private function summary(): array
    {
        self::em()->clear();
        $this->get('');

        return $this->last();
    }

    /** @return array{int, string} how many files the download holds, and flagged-guests.csv */
    private function flagsFile(): array
    {
        $this->get('/csv');
        $path = Filesystem\create_temporary_file();
        File\write($path, (string) $this->client->getResponse()->getContent(), File\WriteMode::Truncate);
        $zip = new ZipArchive();
        self::assertTrue($zip->open($path));
        $found = [$zip->numFiles, (string) $zip->getFromName('flagged-guests.csv')];
        $zip->close();
        Filesystem\delete_file($path);

        return $found;
    }

    private function get(string $path): void
    {
        $this->client->request('GET', '/api/events/' . $this->eventId() . '/service/how-it-went' . $path, server: ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->caller), 'HTTP_ACCEPT_LANGUAGE' => 'en']);
        self::assertSame(200, $this->statusCode());
    }
}
