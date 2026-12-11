<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\Auditor;
use App\Deletion\Pruner;
use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\Persistence\ManagerRegistry;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Throwable;

final class GuestDataRetentionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    private const string NOTICE = 'mail.retention_notice';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('folake@ire.events', 'Africa/Lagos');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->moveTo(Plan::Enterprise);
    }

    #[Test]
    public function turningItOnCountsTheFirstRunsOwnEventsAndNoticesThemNow(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $crossing = $this->ended('Lumen Studio launch', '2026-07-20T13:20:00+00:00');
        $this->ended('Harvest supper', '2026-09-05T20:30:00+00:00');

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame('enterprise', $page['plan']);
        self::assertNull($page['periodDays']);
        self::assertNull($page['nextRun']);
        $first = Type\shape(['at' => Type\string(), 'events' => Type\dict(Type\string(), Type\vec(Type\shape(['id' => Type\string()], true)))], true)->coerce($page['firstRun']);
        self::assertSame(self::RUN_AT, $first['at']);
        self::assertSame([$old, $crossing], Vec\map($first['events']['90'], static fn (array $event): string => $event['id']), 'an event whose 90 days end during the notice week is in the first run');

        $on = $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);

        self::assertSame(200, $this->statusCode(), Json\encode($on));
        self::assertSame(90, $on['periodDays']);
        self::assertSame([$old, $crossing], $this->nextRunIds($on));
        self::assertSame('2026-10-31T13:20:00+00:00', Type\shape(['followingAt' => Type\string()], true)->coerce($on['nextRun'])['followingAt'], 'a release is erased in the run after the next one');
        $notices = $this->notices();
        self::assertCount(1, $notices);
        self::assertSame('folake@ire.events', $notices[0]['address']);
        self::assertMatchesRegularExpression("/· Adunni & Femi's wedding, ended [^\\n]*\\b2026\\b/u", $notices[0]['body'], 'an event’s end carries its year');
        self::assertStringContainsString('Lumen Studio launch', $notices[0]['body']);
        self::assertStringNotContainsString('Harvest supper', $notices[0]['body']);
        self::assertSame(['periodDays' => [null, 90]], $this->audited(GuestDataRetentions::PERIOD_CHANGED)->getChanges());
    }

    #[Test]
    public function aFirstRunWithNoEventsSendsNoNotice(): void
    {
        $this->ended('Harvest supper', '2026-09-05T20:30:00+00:00');

        $on = $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 365]);

        self::assertSame(200, $this->statusCode(), Json\encode($on));
        self::assertSame([], $this->nextRunIds($on));
        self::assertSame([], $this->notices());
    }

    #[Test]
    public function aRunErasesOnItsInstantExactlyWhatItsNoticeNamedAndNoticesTheNext(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $later = $this->ended('Bisi’s birthday', '2026-07-30T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $sameOnLater = $this->guest($later, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);

        self::mockTime(new DateTimeImmutable('2026-10-24T13:19:00+00:00'));
        self::assertSame(0, self::service(GuestDataRetentions::class)->runDue());
        self::assertNotNull($this->guestRow($guest)['full_name'], 'no guest is erased before the run');

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());

        self::assertNull($this->guestRow($guest)['full_name']);
        self::assertNull($this->guestRow($guest)['email']);
        self::assertNotNull($this->guestRow($guest)['erased_at']);
        self::assertSame('adaeze@example.com', $this->guestRow($sameOnLater)['email'], 'the same person on an event the notice did not name is untouched');
        self::assertSame([
            'events' => [null, [$old]],
            'eventCount' => [null, 1],
            'guestCount' => [null, 2],
        ], $this->audited(GuestDataRetentions::RAN)->getChanges());
        self::assertSame('2026-10-24T13:20:00+00:00', $this->audited(GuestDataRetentions::RAN)->getOccurredAt()->format(\DATE_ATOM), 'the run is logged at its own instant');

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame('2026-10-31T13:20:00+00:00', Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at'], 'runs come every 7 × 24 hours');
        self::assertSame([$later], $this->nextRunIds($page));
        self::assertCount(2, $this->notices(), 'the run sends the next run’s notice at its own instant');
    }

    #[Test]
    public function aHeldEventStaysOutOfEveryRunUntilReleasedAndIsThenNamedInTheNextNotice(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);

        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => "   \n "]);
        self::assertSame(422, $this->statusCode());
        self::assertSame([['reason', 'Enter a reason. Nothing is held back without one.']], $this->violations());

        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => Str\repeat('a', 501)]);
        self::assertSame(422, $this->statusCode());
        self::assertSame([['reason', 'Shorten the reason to 500 characters or fewer.']], $this->violations());

        $held = $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => '  ' . Str\repeat('b', 500) . '  ']);
        self::assertSame(200, $this->statusCode(), Json\encode($held));
        self::assertSame([], $this->nextRunIds($held));
        $hold = Type\vec(Type\shape(['eventId' => Type\string(), 'reason' => Type\string(), 'by' => Type\string()], true))->coerce($held['held'])[0];
        self::assertSame([$old, Str\repeat('b', 500)], [$hold['eventId'], $hold['reason']]);

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNotNull($this->guestRow($guest)['full_name'], 'a held event is left out of the run');

        $released = $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        self::assertSame(200, $this->statusCode(), Json\encode($released));
        self::assertSame([], $released['held']);

        self::mockTime(new DateTimeImmutable('2026-10-31T13:20:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNotNull($this->guestRow($guest)['full_name'], 'a released event waits for the next notice');
        self::assertStringContainsString("Adunni & Femi's wedding", Iter\last($this->notices())['body'] ?? '');

        self::mockTime(new DateTimeImmutable('2026-11-07T13:20:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNull($this->guestRow($guest)['full_name']);
    }

    #[Test]
    public function anEventHeldAndReleasedBeforeItsRunIsErasedInThatRun(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'The caterer’s claim is still open.']);

        $released = $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));

        self::assertSame(200, $this->statusCode(), Json\encode($released));
        self::assertSame([$old], $this->nextRunIds($released), 'its notice already named it');
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNull($this->guestRow($guest)['full_name']);
    }

    #[Test]
    public function theAuditLogNamesThePeriodInDaysAndItsAbsenceOff(): void
    {
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 30]);
        $on = $this->audited(GuestDataRetentions::PERIOD_CHANGED);
        self::mockTime(new DateTimeImmutable(self::NOW)->modify('+1 minute'));
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => null]);
        $off = $this->audited(GuestDataRetentions::PERIOD_CHANGED);
        $view = self::service(AuditEntryView::class);

        self::assertSame('Delete guest data after an event: Off → 30 days', $view->exported('en', $on)[0]['changes']);
        self::assertSame('Delete guest data after an event: 30 days → Off', $view->exported('en', $off)[0]['changes']);
        self::assertStringEndsWith('Desactivado → 30 días', (string) $view->exported('es', $on)[0]['changes']);
        self::assertStringEndsWith('30 jours → Désactivé', (string) $view->exported('fr', $off)[0]['changes']);
        self::assertStringEndsWith('Desativado → 30 dias', (string) $view->exported('pt', $on)[0]['changes']);
    }

    #[Test]
    public function theAuditLogShowsAHoldAndAReleaseWithTheirEventAndReasonAndARunWithItsCounts(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'The couple asked for their list back.']);
        $held = $this->audited(GuestDataRetentions::HELD);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        $released = $this->audited(GuestDataRetentions::RELEASED);
        $ran = self::service(Auditor::class)->record(GuestDataRetentions::RAN, 'Organisation', $this->organisation->getId(), changes: [
            'runAt' => [null, self::RUN_AT],
            'events' => [null, [$old]],
            'eventCount' => [null, 1],
            'guestCount' => [null, 12345],
        ]);
        self::em()->flush();
        $view = self::service(AuditEntryView::class);
        $rows = static fn (array $entry): array => Vec\map(
            Type\vec(Type\shape(['label' => Type\string(), 'value' => Type\string()]))->coerce($entry['recorded']),
            static fn (array $row): string => $row['label'] . ': ' . $row['value'],
        );

        $event = "Event: Adunni & Femi's wedding";
        $reason = 'Reason: The couple asked for their list back.';
        self::assertSame([$event, $reason], $rows($view->shown($this->owner, 'en', $held)[0]));
        self::assertSame([$event, $reason], $rows($view->shown($this->owner, 'en', $released)[0]), 'a release shows the hold it ended');
        self::assertSame(['Events: 1', 'Guests: 12,345'], $rows($view->shown($this->owner, 'en', $ran)[0]), 'the run is dated at its instant, so no Ran at row');
        self::assertSame([], $view->shown($this->owner, 'en', $ran)[0]['changes']);

        self::assertSame($event . '; ' . $reason, $view->exported('en', $released)[0]['changes']);
        self::assertSame('Events: 1; Guests: 12,345', $view->exported('en', $ran)[0]['changes']);
        self::assertSame("Evento: Adunni & Femi's wedding; Motivo: The couple asked for their list back.", $view->exported('es', $held)[0]['changes']);
        self::assertMatchesRegularExpression('/Invités\D+12\D345$/u', (string) $view->exported('fr', $ran)[0]['changes'], 'grouped as the reader writes it');
    }

    #[Test]
    public function offCancelsTheNextRunKeepsEveryHoldAndAReleaseStillWorks(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'The caterer’s claim is still open.']);

        $off = $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => null]);

        self::assertSame(200, $this->statusCode(), Json\encode($off));
        self::assertNull($off['nextRun']);
        self::assertCount(1, Type\vec(Type\mixed())->coerce($off['held']));
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(0, self::service(GuestDataRetentions::class)->runDue());
        self::assertNotNull($this->guestRow($guest)['full_name']);

        $released = $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        self::assertSame(200, $this->statusCode(), Json\encode($released));
        self::assertSame([], $released['held']);

        $on = $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(200, $this->statusCode(), Json\encode($on));
        self::assertSame([$old], $this->nextRunIds($on), 'the event released while Off is in the first run once it is on again');
        self::assertStringContainsString("Adunni & Femi's wedding", Iter\last($this->notices())['body'] ?? '', 'and named in its notice');
    }

    #[Test]
    public function aRunCountsOnlyTheGuestsItErased(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::service(Connection::class)->executeStatement("UPDATE guests SET erased_at = '2026-10-18 09:00:00', link_token = NULL, check_in_code = NULL WHERE event_id = :event AND full_name = 'Kemi Adebayo'", ['event' => $old]);

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::service(GuestDataRetentions::class)->runDue();

        self::assertSame([null, 1], $this->audited(GuestDataRetentions::RAN)->getChanges()['guestCount'] ?? null, 'a guest their own request erased earlier is not counted again');
    }

    #[Test]
    public function aRunThatFailsPartWayErasesNothingAndIsErasedAndAuditedOnceOnItsRetry(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $connection = self::service(Connection::class);
        $connection->executeStatement(<<<'SQL'
            CREATE FUNCTION refuse_run_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no run audit today'; END $$;
            CREATE TRIGGER refuse_run_audit BEFORE INSERT ON audit_entries FOR EACH ROW WHEN (NEW.action = 'guest_data.ran') EXECUTE FUNCTION refuse_run_audit();
            SQL);
        self::mockTime(new DateTimeImmutable(self::RUN_AT));

        try {
            self::service(GuestDataRetentions::class)->runDue();
            self::fail('the run did not fail');
        } catch (Throwable) {
        }

        $connection->executeStatement('DROP TRIGGER refuse_run_audit ON audit_entries; DROP FUNCTION refuse_run_audit()');
        self::serviceById('doctrine', ManagerRegistry::class)->resetManager();
        self::assertNotNull($this->guestRow($guest)['full_name'], 'a run that fails erases nothing');

        self::mockTime(new DateTimeImmutable('2026-10-24T13:21:00+00:00'));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());
        self::assertSame(0, self::service(GuestDataRetentions::class)->runDue(), 'a run is taken once');

        self::assertNull($this->guestRow($guest)['full_name']);
        self::assertSame(1, $connection->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'guest_data.ran'"));
        self::assertSame([
            'events' => [null, [$old]],
            'eventCount' => [null, 1],
            'guestCount' => [null, 2],
        ], $this->audited(GuestDataRetentions::RAN)->getChanges());
    }

    #[Test]
    public function onlyAnOwnerSetsThePeriodAnAdminHoldsAndAMemberIsRefused(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $admin = $this->member('julien@ire.events', SeededRole::Admin, 'Europe/London');
        $member = $this->member('ana@ire.events', SeededRole::Member, null);

        $this->as($admin, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(403, $this->statusCode());
        self::assertSame('owner_required', $this->code());

        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($admin, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->as($member, 'GET', $this->path());
        self::assertSame(403, $this->statusCode());
    }

    #[Test]
    public function theRunIsOneInstantWrittenInEachReadersOwnZone(): void
    {
        $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $admin = $this->member('julien@ire.events', SeededRole::Admin, 'Europe/London');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);

        $lagos = Type\shape(['at' => Type\string(), 'written' => Type\string()], true)->coerce($this->as($this->owner, 'GET', $this->path())['nextRun']);
        $london = Type\shape(['at' => Type\string(), 'written' => Type\string()], true)->coerce($this->as($admin, 'GET', $this->path())['nextRun']);

        self::assertSame($lagos['at'], $london['at']);
        self::assertStringContainsString('14:20', $lagos['written']);
        self::assertStringContainsString('14:20', $london['written'], 'London is on BST on 24 Oct, an hour ahead of UTC as Lagos is');
        self::assertNotSame($lagos['written'], $london['written'], 'each names its own zone');
        self::assertCount(2, $this->notices(), 'every Owner and Admin is noticed');
    }

    #[Test]
    public function aFreeOrganisationIsRefusedAndOneThatLeftEnterpriseKeepsItAllReadOnlyUntilItReturns(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $other = $this->ended('Lumen Studio launch', '2026-04-20T21:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $other, 'reason' => 'A claim.']);

        $this->moveTo(Plan::Free);

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame('left', $page['plan']);
        self::assertSame(90, $page['periodDays']);
        self::assertNull($page['nextRun']);
        self::assertNotNull($page['leftEnterpriseAt']);
        self::assertCount(1, Type\vec(Type\mixed())->coerce($page['held']));

        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 30]);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $other));
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNotNull($this->guestRow($guest)['full_name'], 'its next run was cancelled');

        $this->moveTo(Plan::Enterprise);
        self::service(GuestDataRetentions::class)->runDue();
        $back = $this->as($this->owner, 'GET', $this->path());
        self::assertSame('enterprise', $back['plan']);
        self::assertSame([$old], $this->nextRunIds($back), 'it comes back on with its period, less the held events');
    }

    #[Test]
    public function anOrganisationNeverOnEnterpriseSeesOnlyTheLock(): void
    {
        $owner = $this->account('ada@lumen.pt', null);
        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Lumen', 'PT', 'Europe/Lisbon');
        self::em()->flush();
        $path = '/api/orgs/' . $organisation->getId()->toRfc4122() . '/guest-data-retention';

        self::assertSame('free', $this->as($owner, 'GET', $path)['plan']);
        $this->as($owner, 'PUT', $path, ['periodDays' => 90]);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
    }

    #[Test]
    public function thePurgeOfADeletedOrganisationLeavesNoGuestAddressBehind(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2026-03-14T22:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $connection = self::service(Connection::class);
        $connection->executeStatement(
            <<<'SQL'
                WITH s AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
                    VALUES (gen_random_uuid(), 'guest.message', :source, :source, '{}', :now, '{}', '{}', 0, 'fanned_out', :now)
                    RETURNING id
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, address, finished_at)
                SELECT gen_random_uuid(), s.id, NULL, 'guest.message', :source, 'guest', :guest, 'email', 0, 'sent', :now, :now, 1, :now, 'adaeze@example.com', :now FROM s
                SQL,
            ['source' => 'sc-30194', 'guest' => $guest, 'now' => '2026-09-01 14:00:00'],
        );
        $connection->executeStatement("UPDATE organisations SET deleted_at = '2026-08-01 00:00:00' WHERE id = :id", ['id' => $this->organisation->getId()->toRfc4122()]);

        self::service(Pruner::class)->prune();

        self::assertSame(0, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM guests WHERE id = :id', ['id' => $guest])));
        self::assertSame(0, Type\int()->coerce($connection->fetchOne('SELECT COUNT(*) FROM notification_deliveries WHERE recipient_id = :id AND address IS NOT NULL', ['id' => $guest])));
    }

    /** @return list<string> */
    private function nextRunIds(array $page): array
    {
        if (null === $page['nextRun']) {
            return [];
        }

        $events = Type\shape(['events' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce($page['nextRun'])['events'];

        return Vec\map($events, static fn (array $event): string => $event['id']);
    }

    /** @return list<array{address: string, subject: string, body: string}> oldest first */
    private function notices(): array
    {
        $rows = self::service(Connection::class)->fetchAllAssociative(
            "SELECT audience->'conditions'->>'address' AS address, payload->>'subject' AS subject, payload->>'body' AS body FROM scheduled_notifications WHERE type = :type ORDER BY due_at, id",
            ['type' => self::NOTICE],
        );

        return Vec\map($rows, static fn (array $row): array => Type\shape(['address' => Type\string(), 'subject' => Type\string(), 'body' => Type\string()])->coerce($row));
    }

    private function ended(string $name, string $at): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->guest($id, 'Kemi Adebayo', null);
        self::service(Connection::class)->executeStatement('UPDATE events SET ended_at = :at WHERE id = :id', ['at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s'), 'id' => $id]);

        return $id;
    }

    private function guest(string $event, string $name, ?string $email): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $event . '/guests', [
            'fullName' => $name,
            'email' => $email ?? '',
            'mobile' => ['countryCode' => 'NG', 'number' => ''],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    /** @return array<string, mixed> */
    private function guestRow(string $id): array
    {
        $row = self::service(Connection::class)->fetchAssociative('SELECT full_name, email, erased_at FROM guests WHERE id = :id', ['id' => $id]);

        return false === $row ? self::fail('no guest') : $row;
    }

    private function audited(string $action): AuditEntry
    {
        self::em()->clear();

        return Type\instance_of(AuditEntry::class)->coerce(self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => $action, 'subjectId' => $this->organisation->getId()], ['occurredAt' => 'DESC', 'id' => 'DESC']));
    }

    private function moveTo(Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
    }

    private function path(string $tail = ''): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/guest-data-retention' . $tail;
    }

    private function account(string $address, ?string $zone): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person at ' . $address, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $user->setTimezone($zone);
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $seeded, ?string $zone): User
    {
        $user = $this->account($address, $zone);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    /** @return list<array{string, string}> */
    private function violations(): array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($this->last()['violations'] ?? null);

        return Vec\map($violations, static fn (array $violation): array => [$violation['propertyPath'], $violation['message']]);
    }

    private function code(): ?string
    {
        $type = $this->last()['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
