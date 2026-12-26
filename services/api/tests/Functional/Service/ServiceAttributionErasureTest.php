<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Staff\Erasure\ServiceAttributionEraser;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestDataRetention;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\Organisation;
use App\Entity\PlateChange;
use App\Entity\PlatesPerTrip;
use App\Entity\Role;
use App\Entity\SeatingSection;
use App\Entity\ServiceQueue;
use App\Entity\StaffItemStation;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Filesystem;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;
use ZipArchive;

/** sc-207713: the fixed run erases who did what during service, a year after the event ended, and keeps what happened. */
final class ServiceAttributionErasureTest extends ServiceTestCase
{
    /** Seven days before the run, which is 365 days to the second after the event's scheduled end. */
    private const string NOTICED = '2028-02-28T01:00:00Z';

    private const string RUN = '2028-03-06T01:00:00Z';

    private const string NEXT_RUN = '2028-03-13T01:00:00Z';

    private const string NAME = 'Ifeoma Nduka';

    private const string COOK = 'Tunde Bello';

    private const string OTHER = 'Kunle Ajayi';

    private const array TABLES = [
        'guest_requests', 'service_runs', 'service_firings', 'service_queues', 'service_asks', 'service_replacements',
        'plate_changes', 'service_items', 'service_trays', 'service_plates', 'service_steps', 'service_plates_per_trip',
    ];

    /** One statement for each place a person is recorded, that puts `:user` in it alone. */
    private const array SOURCES = [
        'UPDATE guest_requests SET raised_by_id = :user WHERE event_id = :event',
        'UPDATE guest_requests SET taken_by_id = :user WHERE event_id = :event',
        'UPDATE guest_requests SET closed_by_id = :user WHERE event_id = :event',
        'UPDATE service_runs SET started_by_id = :user WHERE event_id = :event',
        'UPDATE service_runs SET ended_by_id = :user WHERE event_id = :event',
        'UPDATE service_firings SET fired_by_id = :user WHERE event_id = :event',
        'UPDATE service_queues SET changed_by_id = :user WHERE event_id = :event',
        'UPDATE service_asks SET asked_by_id = :user WHERE event_id = :event',
        'UPDATE service_replacements SET by_id = :user WHERE event_id = :event',
        'UPDATE plate_changes SET made_by_id = :user WHERE event_id = :event',
        'UPDATE service_items SET changed_by_id = :user WHERE event_id = :event',
        "UPDATE service_items SET run_outs = json_build_array(json_build_object('at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text, 'availableAt', NULL, 'availableBy', NULL)) WHERE event_id = :event",
        "UPDATE service_items SET run_outs = json_build_array(json_build_object('at', '2027-03-06T19:05:00.000+00:00', 'by', NULL, 'availableAt', '2027-03-06T19:06:00.000+00:00', 'availableBy', :user::text)) WHERE event_id = :event",
        "UPDATE service_items SET standing = json_build_object('with', NULL, 'ask', TRUE, 'at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text) WHERE event_id = :event",
        'UPDATE service_trays SET waiter_id = :user WHERE event_id = :event',
        "UPDATE service_trays SET steps = json_build_array(json_build_object('step', 'start', 'at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text)) WHERE event_id = :event",
        "UPDATE service_trays SET steps = json_build_array(json_build_object('step', 'give', 'at', '2027-03-06T19:05:00.000+00:00', 'by', NULL, 'from', :user::text, 'to', NULL)) WHERE event_id = :event",
        "UPDATE service_trays SET steps = json_build_array(json_build_object('step', 'give', 'at', '2027-03-06T19:05:00.000+00:00', 'by', NULL, 'from', NULL, 'to', :user::text)) WHERE event_id = :event",
        "UPDATE service_plates SET steps = json_build_array(json_build_object('stage', 'served', 'at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text)) WHERE event_id = :event",
        "UPDATE service_plates SET sent_back = json_build_array(json_build_object('reason', 'dropped', 'at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text, 'stage', 'served', 'steps', json_build_array())) WHERE event_id = :event",
        "UPDATE service_plates SET sent_back = json_build_array(json_build_object('reason', 'dropped', 'at', '2027-03-06T19:05:00.000+00:00', 'by', NULL, 'stage', 'served', 'steps', json_build_array(json_build_object('stage', 'served', 'at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text)))) WHERE event_id = :event",
        "UPDATE service_plates SET changes = json_build_array(json_build_object('at', '2027-03-06T19:05:00.000+00:00', 'by', :user::text)) WHERE event_id = :event",
        'UPDATE service_steps SET by_id = :user WHERE event_id = :event',
        "UPDATE service_steps SET before = json_build_object('plates', json_build_object('a', json_build_object('steps', json_build_array(json_build_object('stage', 'served', 'at', '', 'by', :user::text)), 'sentBack', json_build_array())), 'trays', json_build_array(), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_object('a', json_build_object('steps', json_build_array(), 'sentBack', json_build_array(json_build_object('reason', 'dropped', 'at', '', 'by', :user::text, 'stage', 'served', 'steps', json_build_array())))), 'trays', json_build_array(), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_object('a', json_build_object('steps', json_build_array(), 'sentBack', json_build_array(json_build_object('reason', 'dropped', 'at', '', 'by', NULL, 'stage', 'served', 'steps', json_build_array(json_build_object('stage', 'served', 'at', '', 'by', :user::text)))))), 'trays', json_build_array(), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_array(), 'trays', json_build_object('a', json_build_array(json_build_object('step', 'start', 'at', '', 'by', :user::text))), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_array(), 'trays', json_build_object('a', json_build_array(json_build_object('step', 'give', 'at', '', 'by', NULL, 'from', :user::text, 'to', NULL))), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_array(), 'trays', json_build_object('a', json_build_array(json_build_object('step', 'give', 'at', '', 'by', NULL, 'from', NULL, 'to', :user::text))), 'items', json_build_array()) WHERE event_id = :event",
        "UPDATE service_steps SET before = json_build_object('plates', json_build_array(), 'trays', json_build_array(), 'items', json_build_object('a', json_build_object('state', 'ready', 'readyIn', NULL, 'changedAt', NULL, 'changedBy', :user::text))) WHERE event_id = :event",
        'INSERT INTO service_plates_per_trip (id, event_id, waiter_id, plates) VALUES (gen_random_uuid(), :event, :user, 3)',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $organisation = self::em()->find(Organisation::class, $this->event->getOrganisation()->getId()) ?? self::fail('no organisation');
        self::em()->persist(new GuestDataRetention($organisation, true));
        self::em()->flush();
    }

    #[Test]
    public function theReportKeepsEveryFigureAndNamesNobodyInItsReadsAndItsDownload(): void
    {
        $reader = $this->admin();
        $this->night();
        $before = $this->summary();
        $filesBefore = $this->files();
        self::assertFalse($before['staffErased']);
        self::assertStringContainsString(self::NAME, Json\encode($before));
        self::assertGreaterThan(0, $this->named());

        $this->erased();

        self::assertSame(0, $this->named());
        $after = $this->summary();
        $unnamed = static fn (array $rows, array $fields): array => Vec\map(Type\vec(Type\mixed_dict())->coerce($rows), static fn (array $row): array => [...$row, ...$fields]);
        self::assertSame([
            ...$before,
            'staffErased' => true,
            'guestsErased' => true,
            'ranOut' => $unnamed($before['ranOut'], ['by' => null, 'availableBy' => null]),
            'sections' => $unnamed($before['sections'], ['people' => []]),
            'declined' => $unnamed($before['declined'], ['by' => null]),
        ], $after);
        $files = $this->files();
        self::assertSame(Vec\keys($filesBefore), Vec\keys($files));
        self::assertSame(Dict\map($filesBefore, self::headings(...)), Dict\map($files, self::headings(...)));
        self::assertStringContainsString(self::NAME, Str\join(Vec\values($filesBefore), ''));
        self::assertStringNotContainsString(self::NAME, Str\join(Vec\values($files), ''));
        self::assertStringContainsString('None left', $files['requests-declined.csv']);

        $this->caller = $reader;

        foreach (['', '/course/' . $this->courseId(), '/floor', '/queues', '/how-its-going', '/team'] as $path) {
            $read = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service' . $path);
            self::assertSame(200, $this->statusCode(), $path . Json\encode($read));
            self::assertStringNotContainsString(self::NAME, Json\encode($read), $path);
        }
    }

    #[Test]
    public function anyOnePlaceThatNamesSomebodyIsEnoughAndIsCleared(): void
    {
        $this->night();
        $this->unnamed();
        self::assertFalse($this->isLeft());
        $user = ['user' => $this->owner->getId()->toRfc4122(), 'event' => $this->event->getId()->toRfc4122()];

        foreach (self::SOURCES as $source) {
            self::assertGreaterThan(0, $this->db()->executeStatement($source, $user), $source);
            self::assertTrue($this->isLeft(), $source);
            self::assertGreaterThan(0, $this->named(), $source);
            $this->unnamed();
            self::assertSame([0, false], [$this->named(), $this->isLeft()], $source);
        }

        self::assertGreaterThan(0, (int) $this->db()->fetchOne('SELECT COUNT(*) FROM service_taps WHERE event_id = :id', ['id' => $user['event']]), 'a kept tap alone does not put it in the run');
    }

    #[Test]
    public function anEventWhoseGuestsAndStaffingWentInAnEarlierRunIsNoticedAndErasedForItsServiceAlone(): void
    {
        $admin = $this->admin();
        $this->night();
        $this->wentEarlier();
        $this->runAt(self::NOTICED);

        self::assertSame([[false, false, true, true]], $this->nextRun());
        $notices = $this->notices();
        self::assertCount(2, $notices);

        foreach ($notices as $address => ['subject' => $subject, 'body' => $body]) {
            self::assertStringContainsString('Staff data deletion', $subject, $address);
            self::assertMatchesRegularExpression('/· Owambe, ended [^·\n]+ · Staff data\n/u', $body, $address);
            self::assertStringContainsString($this->line('whatStaffService'), $body, $address);
            self::assertStringContainsString($this->line('serviceReport'), $body, $address);
            self::assertStringContainsString('/app/events/' . $this->event->getId()->toRfc4122() . '/how-service-went', $body, $address);
            self::assertStringNotContainsString('data-and-control/export', $body, 'that archive holds nothing of service');
            self::assertStringNotContainsString('to export all data', $body, $address);
        }

        $this->caller = $admin;
        self::assertStringContainsString(self::NAME, Str\join(Vec\values($this->files()), ''), 'an admin downloads what the notice sends them to');
        $this->caller = $this->owner;

        $this->runAt(self::RUN);
        self::assertSame(0, $this->named());
        self::assertSame([], $this->nextRun());
    }

    #[Test]
    public function anEventNobodyStartedServiceOnSaysThereIsNoReportToBothRolesAndLosesItsNamesAllTheSame(): void
    {
        $admin = $this->admin();
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'table', 'words' => 'More napkins']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $request = fn (): array => $this->db()->fetchAllNumeric('SELECT words, kind, opened_at, raised_by_id IS NOT NULL FROM guest_requests WHERE event_id = :id', ['id' => $this->event->getId()->toRfc4122()]);
        [[$words, $kind, $openedAt, $isNamed]] = $request();
        self::assertSame(['More napkins', true], [$words, $isNamed]);
        $this->wentEarlier();
        $this->runAt(self::NOTICED);

        foreach ([$this->owner, $admin] as $reader) {
            $this->caller = $reader;
            self::assertSame([[false, false, true, false]], $this->nextRun(), $reader->getName());
            $this->download('');
            $this->assertRefused(409, ErrorCode::ServiceNotEnded->type());
        }

        $notices = $this->notices();
        self::assertSame(['bisi@ire.events', 'owner@ire.events'], Vec\sort(Vec\keys($notices)));

        foreach ($notices as $address => ['body' => $body]) {
            self::assertStringContainsString($this->line('noServiceReport'), $body, $address);
            self::assertStringNotContainsString($this->line('serviceReport'), $body, $address);
            self::assertStringNotContainsString('how-service-went', $body, $address);
            self::assertStringNotContainsString('data-and-control/export', $body, $address);
            self::assertStringNotContainsString('to export all data', $body, $address);
        }

        $this->runAt(self::RUN);
        self::assertSame(0, $this->named());
        self::assertSame([[$words, $kind, $openedAt, false]], $request(), 'the request stays, and nobody is named on it');
        $this->download('');
        $this->assertRefused(409, ErrorCode::ServiceNotEnded->type());
    }

    #[Test]
    public function aNoticeOfDifferentDataOnDifferentEventsPutsEachLineWithItsOwn(): void
    {
        $this->admin();
        $body = $this->as('POST', '/api/orgs/' . $this->event->getOrganisation()->getId()->toRfc4122() . '/events', ['name' => 'Earlier', 'type' => 'wedding', 'startsAt' => '2027-03-06T21:00', 'endsAt' => '2027-03-06T23:00']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $earlier = self::em()->find(Event::class, Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id']) ?? self::fail('no event');
        self::em()->persist(Guest::listed($earlier, 'Femi Alade', NameNormaliser::key('Femi Alade'), null, null, $this->ownerNow(), 'link-earlier', 'EARLIER1'));
        self::service(StaffRoster::class)->add($earlier, new StaffDetails(self::COOK, null, 'tunde@ire.events'), null, null, $this->ownerNow(), allowShared: true);
        self::em()->flush();
        $this->night();
        $this->wentEarlier();
        $this->runAt(self::NOTICED);

        self::assertSame([[true, true, false, false], [false, false, true, true]], $this->nextRun());
        $notices = $this->notices();
        self::assertSame(['bisi@ire.events', 'owner@ire.events'], Vec\sort(Vec\keys($notices)));

        foreach ($notices as $address => ['body' => $body]) {
            $lines = Str\split($body, "\n\n");
            $at = Iter\search(Vec\keys($lines), static fn (int $key): bool => Str\starts_with($lines[$key], '· Owambe')) ?? self::fail('Owambe is not named');
            self::assertStringEndsWith('· Staff data', $lines[$at]);
            self::assertSame([$this->line('doorGone'), $this->line('serviceReport')], [$lines[$at + 1], $lines[$at + 2]], $address);
            self::assertStringEndsWith('/app/events/' . $this->event->getId()->toRfc4122() . '/how-service-went', $lines[$at + 3]);
            self::assertMatchesRegularExpression('/^· Earlier, ended .+ · Guest and staff data$/u', $lines[$at - 1], 'nothing of a report is said of the event with none due');
            self::assertSame([$this->line('whatMixed'), $this->line('whatStaffService')], [$lines[$at + 4], $lines[$at + 5]]);
            self::assertStringNotContainsString($this->line('noServiceReport'), $body);
            self::assertSame('owner@ire.events' === $address, Str\contains($body, '/app/settings/data-and-control/export'), $address);
            self::assertSame('bisi@ire.events' === $address, Str\contains($body, 'ask an owner of Ìrè Events to export all data'), $address);
        }
    }

    #[Test]
    public function aNoticeSentBeforeServiceWasCoveredLeavesItForItsOwnNotice(): void
    {
        $this->night();
        $this->runAt(self::NOTICED);
        $this->db()->executeStatement("UPDATE guest_data_retentions SET run_service_event_ids = '[]'");
        self::em()->clear();

        $this->runAt(self::RUN);
        self::assertGreaterThan(0, $this->named());
        self::assertSame([[false, false, true, true]], $this->nextRun());

        $this->runAt(self::NEXT_RUN);
        self::assertSame(0, $this->named());
    }

    #[Test]
    public function anEventASecondShortOfAYearAtTheRunIsNotNamedAndKeepsWhoDidWhat(): void
    {
        $this->night();
        $this->db()->executeStatement("UPDATE events SET ended_at = '2027-03-07 01:00:01' WHERE id = :id", ['id' => $this->event->getId()->toRfc4122()]);
        self::em()->clear();

        $this->runAt(self::NOTICED);
        self::assertSame([], $this->notices());
        $this->runAt(self::RUN);

        self::assertGreaterThan(0, $this->named());
    }

    #[Test]
    public function whatIsDoneAfterwardsKeepsItsOutcomeAndItsTimeAndNamesNobody(): void
    {
        $this->night();
        $this->erased();

        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'table', 'words' => 'More napkins']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertStringNotContainsString(self::NAME, Json\encode($this->last()));
        $id = Type\string()->coerce($this->db()->fetchOne("SELECT id FROM guest_requests WHERE words = 'More napkins'"));
        $this->post('/requests/' . $id . '/taken');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/requests/' . $id . '/taken');
        self::assertSame(409, $this->statusCode(), 'still taken, though nobody is named');
        $this->post('/requests/' . $id . '/declined', ['reason' => 'None left']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['declined', 'None left', true, true]], $this->db()->fetchAllNumeric('SELECT outcome, reason, taken_at IS NOT NULL, closed_at IS NOT NULL FROM guest_requests WHERE id = :id', ['id' => $id]));

        $tray = $this->startTray();
        self::assertNull($tray['waiter']);
        $this->toTheTable($tray);
        $this->post('/trays/' . $tray['id'] . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['served'], Vec\unique(Vec\values($this->stagesOnTray(Type\string()->coerce($tray['id'])))));
        $this->itemState('jollof rice', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->itemState('jollof rice', 'runOut');
        self::assertStringNotContainsString(self::NAME, Json\encode($this->last()));
        $this->put('/waiters/' . $this->owner->getId()->toRfc4122() . '/plates-per-trip', ['plates' => 4]);

        self::assertSame(0, $this->named());
    }

    #[Test]
    public function aTapSentAgainAfterTheRunIsAnsweredOnceAndNamesNobody(): void
    {
        $this->night();
        $this->staffed();
        $other = $this->account('kunle@ire.events', self::OTHER);
        $this->verified($other);
        $trayId = Type\string()->coerce($this->startTray()['id']);
        $this->post('/trays/' . $trayId . '/pause', ['waiter' => $this->owner->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/trays/' . $trayId . '/give', ['to' => $other->getId()->toRfc4122(), 'waiter' => $this->owner->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->runAt(self::NOTICED);
        self::mockTime(new DateTimeImmutable('2028-03-06T00:30:00Z'));
        $state = ['item' => 'jollof rice', 'state' => 'preparing', 'readyIn' => 5, 'expected' => ['item' => 'ready']];
        $send = fn (string $key, array $body): array => $this->raw('PUT', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/course/' . $this->courseId() . '/items', $body, ['HTTP_IDEMPOTENCY_KEY' => $key]);
        $first = $send('marked-before-the-run', $state);
        self::assertSame(200, $this->statusCode(), Json\encode($first));
        self::assertStringContainsString($this->owner->getId()->toRfc4122(), Json\encode(self::itemsOf($first)));
        $service = Type\mixed_dict()->coerce($first['service']);
        $people = Type\vec(Type\mixed_dict())->coerce(self::tableOf($service, $this->tableKey())['people']);
        self::assertContains([self::NAME, true], Vec\map($people, static fn (array $one): array => [$one['name'], $one['you']]));
        $tray = self::trayOf($service, $trayId);
        self::assertStringContainsString(self::COOK, Json\encode($tray['stops']));
        self::assertStringContainsString($other->getId()->toRfc4122(), Json\encode($tray['steps']));
        $refused = $send('refused-before-the-run', [...$state, 'state' => 'ready', 'readyIn' => null, 'expected' => ['item' => 'ready']]);
        self::assertSame(409, $this->statusCode());
        self::assertStringContainsString(self::NAME, Json\encode($refused));
        $this->read();
        $this->runAt(self::RUN);
        $steps = $this->steps();

        $again = $send('marked-before-the-run', $state);
        self::assertSame(200, $this->statusCode());
        self::assertStringNotContainsString($this->owner->getId()->toRfc4122(), Json\encode(self::itemsOf($again)));

        foreach ([self::NAME, self::OTHER, self::COOK, $this->owner->getId()->toRfc4122(), $other->getId()->toRfc4122()] as $who) {
            self::assertStringNotContainsString($who, Json\encode($again));
        }

        $service = Type\mixed_dict()->coerce($again['service']);
        self::assertSame([], self::tableOf($service, $this->tableKey())['people'], 'as a fresh read has it');
        self::assertSame([[]], Vec\unique(Vec\map(Type\vec(Type\mixed_dict())->coerce(self::trayOf($service, $trayId)['stops']), static fn (array $stop): mixed => $stop['cooks'])));
        $refusedAgain = $send('refused-before-the-run', [...$state, 'state' => 'ready', 'readyIn' => null, 'expected' => ['item' => 'ready']]);
        self::assertSame([409, ErrorCode::ServiceChanged->value], [$this->statusCode(), Str\after_last(Type\string()->coerce($refusedAgain['type']), '/')]);
        self::assertStringNotContainsString(self::NAME, Json\encode($refusedAgain));
        self::assertSame([$steps, 0], [$this->steps(), $this->named()], 'nothing is done twice');
    }

    #[Test]
    public function aRestoredBackupLosesWhoDidWhatAgain(): void
    {
        $this->night();
        $this->erased();
        $ids = ['user' => $this->owner->getId()->toRfc4122(), 'event' => $this->event->getId()->toRfc4122()];
        $this->db()->executeStatement('UPDATE events SET service_attribution_erased_at = NULL WHERE id = :event', ['event' => $ids['event']]);

        foreach (self::SOURCES as $source) {
            $this->db()->executeStatement($source, $ids);
        }

        self::assertTrue($this->isLeft());
        self::service(StaffingEraser::class)->replayKept();
        self::em()->clear();

        self::assertSame([0, false], [$this->named(), $this->isLeft()]);
        self::assertTrue($this->summary()['staffErased']);
    }

    #[Test]
    public function anotherEventsServiceKeepsWhoDidWhat(): void
    {
        $this->night();
        $mine = $this->event->getId()->toRfc4122();
        $body = $this->as('POST', '/api/orgs/' . $this->event->getOrganisation()->getId()->toRfc4122() . '/events', ['name' => 'Later', 'type' => 'wedding', 'startsAt' => '2027-09-06T16:00', 'endsAt' => '2027-09-07T02:00']);
        $later = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::em()->persist(new PlatesPerTrip(self::em()->find(Event::class, $later) ?? self::fail('no event'), $this->ownerNow(), 3));
        self::em()->flush();

        $this->erased();

        self::assertSame([0, 1], [$this->named($mine), $this->named($later)]);
    }

    /** The owner and another waiter on the table's section, and a cook on the station the jollof comes from. */
    private function staffed(): void
    {
        $this->verified($this->owner);
        $event = $this->eventNow();
        $section = new StaffStation($event, StationKind::Section, 'Section A', NameNormaliser::key('Section A'), self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section'), 0);
        $grill = new StaffStation($event, StationKind::Place, 'Grill', NameNormaliser::key('Grill'), null, 1);
        $course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        Iter\apply([$section, $grill, new StaffItemStation($course, 'jollof rice', $grill)], static fn (object $row) => self::em()->persist($row));
        self::em()->flush();

        foreach ([[self::NAME, 'owner@ire.events', $section], [self::OTHER, 'kunle@ire.events', $section], [self::COOK, 'tunde@ire.events', $grill]] as [$name, $address, $station]) {
            self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $this->ownerNow(), allowShared: true)->setStation($station);
        }

        self::em()->flush();
    }

    private function verified(User $user): void
    {
        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user->getId()]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
    }

    /** A service with every kind of record in it, ended at 19:30. */
    private function night(): void
    {
        $this->course = self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course');
        $this->course->listOwnItems(['Jollof rice', 'Plantain', 'Moin moin']);
        self::em()->flush();
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->db()->executeStatement("UPDATE service_plates SET items = '[{\"key\":\"jollof rice\",\"name\":null},{\"key\":\"plantain\",\"name\":null}]'");
        self::em()->clear();
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . $tray['id'] . '/all-served');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/plates/' . Type\string()->coerce($this->orderOf('Adaeze Obi')['id']) . '/sent-back', ['reason' => 'dropped']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->itemState('plantain', 'runOut');
        $this->post('/course/' . $this->courseId() . '/items/asks', ['item' => 'plantain', 'guest' => $this->guests['Adaeze Obi']->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/course/' . $this->courseId() . '/items/answers', ['item' => 'plantain', 'with' => 'moin moin', 'guest' => $this->guests['Adaeze Obi']->getId()->toRfc4122()]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'plantain']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        foreach (['A high chair' => '/done', 'More bread' => '/declined'] as $words => $how) {
            $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'table', 'words' => $words]);
            $id = Type\string()->coerce($this->db()->fetchOne('SELECT id FROM guest_requests WHERE words = :words', ['words' => $words]));
            $this->post('/requests/' . $id . $how, '/declined' === $how ? ['reason' => 'None left'] : []);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        self::em()->clear();
        $owner = $this->ownerNow();
        $at = new DateTimeImmutable('2027-03-06T19:10:00Z');
        $dish = new MenuDish(self::em()->find(MenuCourse::class, $this->course->getId()) ?? self::fail('no course'), null, 'Jollof rice', null, null, [], 0);
        $queue = new ServiceQueue($this->eventNow(), self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section'), [$this->tableKey()]);
        $queue->reorder([$this->tableKey()], $owner, $at);
        $change = new PlateChange(self::em()->find(Guest::class, $this->guests['Bola Ade']->getId()) ?? self::fail('no guest'), $dish, null, $at, $owner);
        Iter\apply([$dish, $queue, $change, new PlatesPerTrip($this->eventNow(), $owner, 3)], static fn (object $row) => self::em()->persist($row));
        $this->eventNow()->makeLive(new DateTimeImmutable('2027-03-06T12:00:00Z'));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-06T19:30:00Z'));
        $this->post('/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
    }

    /** @return array<string, array{subject: string, body: string}> by address */
    private function notices(): array
    {
        $rows = Type\vec(Type\shape(['address' => Type\string(), 'subject' => Type\string(), 'body' => Type\string()]))->coerce($this->db()->fetchAllAssociative(
            "SELECT audience->'conditions'->>'address' AS address, payload->>'subject' AS subject, payload->>'body' AS body FROM scheduled_notifications WHERE type = 'mail.retention_notice' ORDER BY due_at, id",
        ));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [$row['address'], ['subject' => $row['subject'], 'body' => $row['body']]]));
    }

    private function erased(): void
    {
        $this->runAt(self::NOTICED);
        $this->runAt(self::RUN);
    }

    private function runAt(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        self::service(GuestDataRetentions::class)->runDue();
        self::em()->clear();
    }

    /** As a run before this one left the event, with nothing of its guests or its staffing to erase. */
    private function wentEarlier(): void
    {
        $id = ['id' => $this->event->getId()->toRfc4122()];
        $this->db()->executeStatement('UPDATE guests SET erased_at = NOW(), link_token = NULL, check_in_code = NULL WHERE event_id = :id', $id);
        $this->db()->executeStatement('UPDATE events SET staffing_erased_at = NOW() WHERE id = :id', $id);
        self::em()->clear();
    }

    /** Every name cleared, and the event left as one the run has yet to come to. */
    private function unnamed(): void
    {
        $id = $this->event->getId()->toRfc4122();
        self::service(ServiceAttributionEraser::class)->wipe([$id], new DateTimeImmutable(self::RUN));
        $this->db()->executeStatement('UPDATE events SET service_attribution_erased_at = NULL WHERE id = :id', ['id' => $id]);
        self::em()->clear();
    }

    private function isLeft(): bool
    {
        return (bool) $this->db()->fetchOne('SELECT ' . ServiceAttributionEraser::LEFT_TO_ERASE . ' FROM events e WHERE e.id = :id', ['id' => $this->event->getId()->toRfc4122()]);
    }

    /** The service records with the owner's account anywhere in them. */
    private function named(?string $eventId = null): int
    {
        return Iter\reduce(self::TABLES, fn (int $sum, string $table): int => $sum + (int) $this->db()->fetchOne(
            'SELECT COUNT(*) FROM ' . $table . ' t WHERE t.event_id = :event AND t::text LIKE :user',
            ['event' => $eventId ?? $this->event->getId()->toRfc4122(), 'user' => '%' . $this->owner->getId()->toRfc4122() . '%'],
        ), 0);
    }

    private function steps(): int
    {
        return (int) $this->db()->fetchOne('SELECT COUNT(*) FROM service_steps WHERE event_id = :id', ['id' => $this->event->getId()->toRfc4122()]);
    }

    /** @return list<array{bool, bool, bool, bool}> each event's guests, staffing, service and report */
    private function nextRun(): array
    {
        $body = $this->as('GET', '/api/orgs/' . $this->event->getOrganisation()->getId()->toRfc4122() . '/guest-data-retention');
        $run = Type\nullable(Type\shape(['events' => Type\vec(Type\shape(['guests' => Type\bool(), 'staffing' => Type\bool(), 'service' => Type\bool(), 'serviceReport' => Type\bool()], true))], true))->coerce($body['nextRun'] ?? null);

        return Vec\map($run['events'] ?? [], static fn (array $event): array => [$event['guests'], $event['staffing'], $event['service'], $event['serviceReport']]);
    }

    private function line(string $key): string
    {
        return self::service(TranslatorInterface::class)->trans('retentionNotice.' . $key, [], 'emails', 'en');
    }

    private function admin(): User
    {
        $user = $this->account('bisi@ire.events', 'Bisi Admin');
        $organisation = self::em()->find(Organisation::class, $this->event->getOrganisation()->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Admin]) ?? self::fail('no admin role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function eventNow(): Event
    {
        return self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
    }

    private function ownerNow(): User
    {
        return self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
    }

    /** @param array<array-key, mixed> $answer */
    private static function itemsOf(array $answer): mixed
    {
        return Type\mixed_dict()->coerce($answer['service'])['items'] ?? self::fail('no items');
    }

    /** @return array<array-key, mixed> */
    private function summary(): array
    {
        $this->download('');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->last();
    }

    private function download(string $path): void
    {
        self::em()->clear();
        $this->client->request('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-it-went' . $path, server: ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->caller), 'HTTP_ACCEPT_LANGUAGE' => 'en']);
    }

    /** @return array<string, string> */
    private function files(): array
    {
        $this->download('/csv');
        self::assertSame(200, $this->statusCode());
        $path = Filesystem\create_temporary_file();
        File\write($path, (string) $this->client->getResponse()->getContent(), File\WriteMode::Truncate);
        $zip = new ZipArchive();
        self::assertTrue($zip->open($path));
        $files = [];

        for ($at = 0; $at < $zip->numFiles; ++$at) {
            $files[(string) $zip->getNameIndex($at)] = (string) $zip->getFromIndex($at);
        }

        $zip->close();
        Filesystem\delete_file($path);

        return $files;
    }

    private static function headings(string $file): string
    {
        return Str\split($file, "\r\n")[0];
    }
}
