<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\SupportOverride;
use App\Enum\CataloguePart;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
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

    private const string FOUR_PLANS = '2026-12-16 country tier prices';

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->pinPlanPublications();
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
        self::assertSame($firstRun->modify('+7 days')->format(\DATE_ATOM), Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at'], 'its first run erases nothing, so the page shows the one after, before its notice goes');
        self::assertSame([$old], $this->nextRunIds($page));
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
    public function aFreeOrganisationFoundedOnTheFourPlanCatalogueStartsWithFixedRetention(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-17T13:20:00+00:00'));
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen Studio', 'PT', 'Europe/Lisbon');
        self::em()->flush();

        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::assertSame([Plan::Free, self::FOUR_PLANS], [$subscription->getPlan(), $subscription->getCatalogueVersion()->getName()]);
        $firstRun = $this->createdAt()->modify('+7 days');
        $retentions = self::service(GuestDataRetentions::class);
        $retentions->runDue();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(200, $this->statusCode());
        self::assertSame(['free', 365, null], [$page['plan'], $page['periodDays'], $page['firstRun']]);
        self::assertSame($firstRun->format(\DATE_ATOM), Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at']);
        self::assertSame([], $this->nextRunIds($page));
        self::assertSame([], $this->notices());
    }

    /** @return iterable<string, array{Plan}> */
    public static function paidPlans(): iterable
    {
        yield 'Solo' => [Plan::Solo];
        yield 'Agency' => [Plan::Agency];
    }

    #[Test]
    #[DataProvider('paidPlans')]
    public function aNoticedRunSurvivesPublicationPurchaseAndReturnToFree(Plan $paid): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-15T13:20:00+00:00'));
        $event = $this->ended('Lumen Studio launch', '2025-12-21T13:20:00+00:00');
        $later = $this->ended('Winter supper', '2025-12-23T13:20:00+00:00');
        $guest = $this->guest($event, 'Bola Ade', 'bola@example.com');
        $kept = $this->guest($later, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->shipped();
        $retentions = self::service(GuestDataRetentions::class);
        $retentions->runDue();
        $before = $this->as($this->owner, 'GET', $this->path());
        $notices = $this->notices();
        self::assertCount(1, $notices);
        self::assertSame([$event], $this->nextRunIds($before));

        $this->moveToFourPlanCatalogue();
        self::assertSame($before, $this->as($this->owner, 'GET', $this->path()));

        $purchaseAt = new DateTimeImmutable('2026-12-17T13:20:00+00:00');
        self::mockTime($purchaseAt);
        $provider = self::service(ProviderStates::class);
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::assertTrue($provider->apply($subscription, new SubscriptionState(SubscriptionSource::Paddle, 'sub_retention', $paid, SubscriptionStatus::Active, $purchaseAt->modify('+1 month')), ChangedBy::provider('evt_purchase', $purchaseAt)));
        self::assertSame($paid, $subscription->getPlan());
        self::assertSame($before, $this->as($this->owner, 'GET', $this->path()));
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $event, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $event));
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);

        $cancelAt = new DateTimeImmutable('2026-12-21T13:20:00+00:00');
        self::mockTime($cancelAt);
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::assertTrue($provider->apply($subscription, new SubscriptionState(SubscriptionSource::Paddle, 'sub_retention', $paid, SubscriptionStatus::Cancelled, null), ChangedBy::provider('evt_cancelled', $cancelAt)));
        self::assertSame(Plan::Free, $subscription->getPlan());
        self::assertSame($before, $this->as($this->owner, 'GET', $this->path()));
        self::assertSame($notices, $this->notices());
        self::assertSame(0, $retentions->runDue());
        self::assertNotNull($this->guestRow($guest)['full_name']);

        self::mockTime(new DateTimeImmutable('2026-12-22T13:20:00+00:00'));
        self::assertSame(1, $retentions->runDue());
        self::assertNull($this->guestRow($guest)['full_name']);
        self::assertNotNull($this->guestRow($kept)['full_name']);
    }

    #[Test]
    public function nobodyCanHoldOrReleaseOrChangeThePeriod(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();

        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
    }

    #[Test]
    public function movingOntoEnterpriseCancelsTheNextRunAndLeavesItOff(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();
        self::assertCount(1, $this->notices());

        $this->moveToFourPlanCatalogue();
        $this->moveTo(Plan::Solo);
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
        $this->moveToFourPlanCatalogue();
        $this->moveTo(Plan::Enterprise);
        $this->moveTo(Plan::Agency);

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
        $this->moveToFourPlanCatalogue();
        $this->moveTo(Plan::Enterprise);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(200, $this->statusCode());
        $this->moveTo(Plan::Solo);

        self::mockTime(new DateTimeImmutable('2027-06-01T00:00:00+00:00'));
        self::service(GuestDataRetentions::class)->runDue();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['left', 90, null], [$page['plan'], $page['periodDays'], $page['nextRun']]);
        self::assertSame($old, Type\vec(Type\shape(['eventId' => Type\string()], true))->coerce($page['held'])[0]['eventId']);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $old));
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        self::assertNotNull($this->guestRow($guest)['full_name']);
    }

    #[Test]
    public function aSupportOverrideLiftingTheSettingLeavesTheFixedPeriodRunningAndItStillRunsAfterTheOverrideEnds(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $later = $this->ended('Lumen Studio launch', '2025-10-27T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $laterGuest = $this->guest($later, 'Bola Ade', 'bola@example.com');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();
        $this->override('2026-10-31T00:00:00+00:00');

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365, null], [$page['plan'], $page['periodDays'], $page['firstRun']], 'the override does not put it on Enterprise');
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $old, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403, 'enterprise'], [$this->code(), $this->statusCode(), $this->last()['availableOn'] ?? null]);

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue(), 'the run comes due while the override is active');
        self::assertNull($this->guestRow($guest)['full_name']);

        self::mockTime(new DateTimeImmutable('2026-10-31T13:20:00+00:00'));
        self::service(Entitlements::class)->forget($this->organisation->getId());
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue(), 'and after it ends');
        self::assertNull($this->guestRow($laterGuest)['full_name']);
        $after = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365], [$after['plan'], $after['periodDays']]);
    }

    #[Test]
    public function aRetentionTheMigrationWroteWithNoRunReadsItsFirstRunAWeekFromNowNotFromWhenTheOrganisationWasCreated(): void
    {
        self::service(Connection::class)->executeStatement("UPDATE organisations SET created_at = '2024-03-01 09:00:00' WHERE id = :id", ['id' => $this->organisation->getId()->toRfc4122()]);
        $this->shipped();

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(self::RUN_AT, Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at']);
    }

    /** As the migration leaves an organisation that exists when the fixed period ships. */
    private function shipped(): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::em()->persist(new GuestDataRetention($organisation, true));
        self::em()->flush();
    }

    private function pinPlanPublications(): void
    {
        $connection = self::service(Connection::class);
        $connection->executeStatement('ALTER TABLE catalogue_versions DISABLE TRIGGER catalogue_version_unchanged');
        $versions = self::service(CatalogueVersionRepository::class);
        foreach ([
            '2026-12-01 non-payment' => '2026-12-01 18:00:00',
            '2026-12-08 enquiries' => '2026-12-08 21:00:00',
            '2026-12-13 support overrides' => '2026-12-13 16:00:00',
            '2026-12-13 enterprise trial' => '2026-12-13 18:00:00',
            '2026-12-16 solo and agency' => '2026-12-16 13:00:00',
            self::FOUR_PLANS => '2026-12-16 15:00:00',
        ] as $name => $publishedAt) {
            $connection->executeStatement(
                'UPDATE catalogue_versions SET published_at = :publishedAt, effective_from = :publishedAt WHERE part = :part AND name = :name',
                ['publishedAt' => $publishedAt, 'part' => CataloguePart::Plans->value, 'name' => $name],
            );
            $version = $versions->findOneByName(CataloguePart::Plans, $name) ?? self::fail("Plan catalogue {$name} is missing.");
            self::em()->refresh($version);
        }
        $connection->executeStatement('ALTER TABLE catalogue_versions ENABLE TRIGGER catalogue_version_unchanged');
        self::service(Catalogue::class)->forget();
    }

    private function moveToFourPlanCatalogue(): void
    {
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, self::FOUR_PLANS) ?? self::fail('Four-plan catalogue is missing.');
        self::service(SubscriptionChanger::class)->moveToCatalogueVersion([$subscription], $version, ChangedBy::staff('Ada at Soirely', 'Published four plans'));
    }

    private function live(string $name): string
    {
        $id = $this->ended($name, '2026-01-01T00:00:00+00:00');
        self::service(Connection::class)->executeStatement('UPDATE events SET ended_at = NULL WHERE id = :id', ['id' => $id]);

        return $id;
    }

    private function override(string $endsAt): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        $agent = self::em()->find($this->owner::class, $this->owner->getId()) ?? self::fail('gone');
        self::em()->persist(new SupportOverride($organisation, null, PlanFeature::GuestDataDeletion, null, new DateTimeImmutable($endsAt), $agent, 'A claim on Saturday.', new DateTimeImmutable(self::NOW)));
        self::em()->flush();
        self::service(Entitlements::class)->forget($this->organisation->getId());
        self::assertTrue(self::service(GuestDataRetentions::class)->unlocked($organisation), 'the override lifts the setting');
    }

    private function createdAt(): DateTimeImmutable
    {
        self::em()->clear();

        return (self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'))->getCreatedAt();
    }
}
