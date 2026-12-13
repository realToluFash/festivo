<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Enum\Plan;
use App\Tests\ApiTestCase;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** In an organisation never on Enterprise, each event's guests are erased 365 days after it ends, after a week's notice (sc-150569). */
final class FixedGuestDataRetentionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use RunsGuestDataRetention;

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('ada@lumen.pt', 'Europe/Lisbon');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen', 'PT', 'Europe/Lisbon');
        self::em()->flush();
    }

    #[Test]
    public function atShipAnEvent365DaysPastItsEndIsNoticedAtOnceAndErasedInTheRunAWeekLater(): void
    {
        $due = $this->ended("Adunni & Femi's wedding", '2025-10-24T13:20:00+00:00');
        $dayShort = $this->ended('Lumen Studio launch', '2025-10-25T13:20:00+00:00');
        $guest = $this->guest($due, 'Adaeze Okonkwo', 'adaeze@example.com');
        $kept = $this->guest($dayShort, 'Adaeze Okonkwo', 'adaeze@example.com');
        $notYetEnded = $this->live('Harvest supper');
        $this->shipped();

        self::service(GuestDataRetentions::class)->runDue();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode(), Json\encode($page));
        self::assertSame(['free', 365], [$page['plan'], $page['periodDays']]);
        self::assertSame(self::RUN_AT, Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at']);
        self::assertSame([$due], $this->nextRunIds($page), 'one day short of 365, or not yet at its end, is in no run');
        self::assertNull($page['firstRun']);
        $notices = $this->notices();
        self::assertCount(1, $notices);
        self::assertStringContainsString('365 days after an event ends', $notices[0]['body']);
        self::assertStringContainsString('Nobody can hold an event back on your plan.', $notices[0]['body']);
        self::assertStringContainsString('open its Guests page and choose Export', $notices[0]['body']);
        self::assertStringNotContainsString('delete-guest-data', $notices[0]['body'], 'there is nothing to do in Settings');

        self::mockTime(new DateTimeImmutable('2026-10-24T13:19:00+00:00'));
        self::assertSame(0, self::service(GuestDataRetentions::class)->runDue());
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());

        self::assertNull($this->guestRow($guest)['full_name']);
        self::assertSame('adaeze@example.com', $this->guestRow($kept)['email']);
        self::assertSame(['events' => [null, [$due]], 'eventCount' => [null, 1], 'guestCount' => [null, 2]], $this->audited(GuestDataRetentions::RAN)->getChanges());
        $next = $this->as($this->owner, 'GET', $this->path());
        self::assertSame('2026-10-31T13:20:00+00:00', Type\shape(['at' => Type\string()], true)->coerce($next['nextRun'])['at'], 'runs come every 7 × 24 hours');
        self::assertSame([$dayShort], $this->nextRunIds($next), 'it reaches 365 days during the next notice week');
        self::assertNotContains($notYetEnded, $this->nextRunIds($next));
    }

    #[Test]
    public function aNewOrganisationsFirstRunIsAWeekAfterItWasCreatedNamesNothingAndNoGuestGoesWithoutANotice(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2024-06-01T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $firstRun = $this->createdAt()->modify('+7 days');

        $before = $this->as($this->owner, 'GET', $this->path());
        self::assertSame($firstRun->format(\DATE_ATOM), Type\shape(['at' => Type\string()], true)->coerce($before['nextRun'])['at'], 'read the same before its retention is written');
        self::service(GuestDataRetentions::class)->runDue();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365], [$page['plan'], $page['periodDays']]);
        self::assertSame($firstRun->format(\DATE_ATOM), Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at']);
        self::assertSame([], $this->nextRunIds($page));
        self::assertSame([], $this->notices());

        self::mockTime($firstRun);
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());
        self::assertNotNull($this->guestRow($guest)['full_name'], 'its first run named nothing, so it erases nothing');
        self::assertCount(1, $this->notices(), 'the first run notices the next');

        self::mockTime($firstRun->modify('+7 days'));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNull($this->guestRow($guest)['full_name']);
    }

    #[Test]
    public function nobodyCanHoldOrReleaseOrChangeThePeriod(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();

        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
    }

    #[Test]
    public function movingOntoEnterpriseCancelsTheNextRunAndLeavesItOff(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();
        self::assertCount(1, $this->notices());

        $this->moveTo(Plan::Enterprise);

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['enterprise', null, null], [$page['plan'], $page['periodDays'], $page['nextRun']]);
        self::mockTime(new DateTimeImmutable('2027-06-01T00:00:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNotNull($this->guestRow($guest)['full_name'], 'Off on Enterprise erases nothing');
    }

    #[Test]
    public function anOrganisationThatLeftEnterpriseWithItOffReadsOffAndIsInNoRun(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->moveTo(Plan::Enterprise);
        $this->moveTo(Plan::Free);

        self::service(GuestDataRetentions::class)->runDue();
        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', null, null], [$page['plan'], $page['periodDays'], $page['nextRun']]);

        self::mockTime(new DateTimeImmutable('2027-06-01T00:00:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();
        self::assertNotNull($this->guestRow($guest)['full_name']);
        self::assertSame([], $this->notices());
    }

    #[Test]
    public function anOrganisationThatLeftEnterpriseWithAPeriodKeepsItsDowngradedState(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->moveTo(Plan::Enterprise);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->moveTo(Plan::Free);

        self::mockTime(new DateTimeImmutable('2027-06-01T00:00:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['left', 90, null], [$page['plan'], $page['periodDays'], $page['nextRun']]);
        self::assertNotNull($this->guestRow($guest)['full_name']);
    }

    /** As the migration leaves an organisation that exists when the fixed period ships. */
    private function shipped(): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::em()->persist(new GuestDataRetention($organisation, true));
        self::em()->flush();
    }

    private function live(string $name): string
    {
        $id = $this->ended($name, '2026-01-01T00:00:00+00:00');
        self::service(Connection::class)->executeStatement('UPDATE events SET ended_at = NULL WHERE id = :id', ['id' => $id]);

        return $id;
    }

    private function createdAt(): DateTimeImmutable
    {
        self::em()->clear();

        return (self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'))->getCreatedAt();
    }
}
