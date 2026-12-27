<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Model\PlanTerms;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\HardLimits;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Support\Mail\SupportOverrideNotice;
use App\Domain\Billing\Support\SupportOverrides;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Organisation;
use App\Entity\SupportGrant;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SubscriptionSource;
use App\Enum\SupportPermission;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-147454: support lifts a limit or turns on a feature for one organisation until a day at most the catalogue's 30 days away, and ends it early. */
final class SupportOverrideTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private User $staff;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-11T10:42:00Z'));
        $this->owner = $this->account('owner@casa.lumen', 'Funmi Adeyemi');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Casa Lumen', 'US', 'UTC');
        $this->staff = $this->account('ana@soirely.test', 'Ana Lima');
        self::onboard($this->staff, withOrganisation: false);
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
        // The clock is set before the version that gives the 30 days took effect, so the organisation is put on it as the migration put everyone.
        self::em()->getConnection()->executeStatement(
            "UPDATE subscriptions SET catalogue_version_id = (SELECT id FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-13 support overrides') WHERE organisation_id = ?",
            [$this->organisation->getId()->toRfc4122()],
        );
        self::em()->clear();
        self::service(Entitlements::class)->forget($this->organisation->getId());
    }

    #[Test]
    public function itOffersWhatTheFreePlanCanLiftAndAnOverrideAppliesWithItsEmails(): void
    {
        $form = $this->as($this->staff, 'GET', $this->path());
        self::assertResponseIsSuccessful();
        $limits = Type\vec(Type\shape(['key' => Type\string(), 'planValue' => Type\nullable(Type\int())]))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($form['offered'])['limits']);
        self::assertNotContains('sms', Vec\map($limits, static fn (array $limit): string => $limit['key']), 'a text is paid in credits, so nothing caps it');
        self::assertSame(['first' => '2026-12-12', 'last' => '2027-01-10', 'days' => 30], $form['window']);
        self::assertSame([], $form['active']);

        $plan = $this->planValue(CatalogueLimit::LiveEvents);
        $row = $this->as($this->staff, 'POST', $this->path(), $this->form(['value' => (string) ($plan + 10)]));
        self::assertResponseStatusCodeSame(201);
        self::assertSame(['limit', 'live_events', $plan, $plan + 10, '2026-12-18', 'Ana Lima', 'Wedding on Saturday', null], [$row['kind'], $row['key'], $row['planValue'], $row['value'], $row['endsOn'], $row['agent'], $row['reason'], $row['ended']]);
        self::assertSame($plan + 10, $this->allowed());

        $audit = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\string(), 'changes' => Type\string()], true)->coerce(self::em()->getConnection()->fetchAssociative(
            "SELECT actor_type, actor_label, changes FROM audit_entries WHERE action = 'organisation.override_added'",
        ));
        self::assertSame(['agent', 'Ana Lima'], [$audit['actor_type'], $audit['actor_label']]);
        self::assertSame(['override.limit.live_events' => [$plan, $plan + 10], 'endsOn' => [null, '2026-12-18'], 'reason' => [null, 'Wedding on Saturday']], Json\decode($audit['changes']));

        self::assertSame(['started' => '2026-12-11 10:42:00', 'ending' => '2026-12-16 00:00:00'], $this->notices());
    }

    #[Test]
    public function anOverrideEndingWithinThreeDaysGetsOnlyTheFirstEmail(): void
    {
        $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-13']));
        self::assertResponseStatusCodeSame(201);

        self::assertSame(['started' => '2026-12-11 10:42:00'], $this->notices());
    }

    #[Test]
    public function itEndsOnItsDateAndWhatWasMadeStays(): void
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);
        $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-12']));
        self::mockTime(new DateTimeImmutable('2026-12-12T23:59:59Z'));
        self::service(Entitlements::class)->forget($this->organisation->getId());
        self::assertSame($plan + 2, $this->allowed(), 'it runs to the end of its last day in UTC');

        self::mockTime(new DateTimeImmutable('2026-12-13T00:00:00Z'));
        self::service(Entitlements::class)->forget($this->organisation->getId());
        self::assertSame($plan, $this->allowed());

        $form = $this->as($this->staff, 'GET', $this->path());
        self::assertSame([], $form['active']);
        $ended = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($form['ended']);
        self::assertSame(['by' => null, 'at' => '2026-12-13T00:00:00+00:00', 'reason' => null], $ended[0]['ended']);
    }

    #[Test]
    public function anOverrideEndingOnItsDateIsRecordedOnceBySystemAtTheEndOfTheDay(): void
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);
        $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-12']));
        $overrides = self::service(SupportOverrides::class);

        self::mockTime(new DateTimeImmutable('2026-12-12T23:59:59Z'));
        self::assertSame(0, $overrides->recordLapsed(), 'it runs to the end of its last day');

        self::mockTime(new DateTimeImmutable('2026-12-13T00:01:00Z'));
        self::assertSame(1, $overrides->recordLapsed());
        self::assertSame(0, $overrides->recordLapsed(), 'a second run records nothing more');
        self::assertSame(1, $this->audited(SupportOverrides::LAPSED));

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => SupportOverrides::LAPSED]) ?? self::fail('not audited');
        self::assertSame('2026-12-12T23:59:59+00:00', $entry->getOccurredAt()->format(\DATE_ATOM));
        $shown = self::service(AuditEntryView::class)->shown($this->owner, 'en', $entry)[0];
        self::assertSame('An override for Casa Lumen ended', $shown['what']);
        self::assertSame('system', Type\dict(Type\string(), Type\mixed())->coerce($shown['who'])['kind']);
        self::assertSame([Str\format('Live events: %d → %d', $plan + 2, $plan)], $shown['changes'], 'no reason and no ends row');
    }

    #[Test]
    public function aDeletedOrganisationsOverrideWaitsForItsRestoreAndKeepsNoOtherFromItsEntry(): void
    {
        $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-12']));
        $other = $this->account('owner@casa.ngozi', 'Ngozi Eze');
        self::onboard($other, withOrganisation: false);
        $deleted = self::service(OrganisationFounder::class)->found($other, 'Casa Ngozi', 'US', 'UTC');
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            'UPDATE subscriptions SET catalogue_version_id = (SELECT catalogue_version_id FROM subscriptions WHERE organisation_id = ?) WHERE organisation_id = ?',
            [$this->organisation->getId()->toRfc4122(), $deleted->getId()->toRfc4122()],
        );
        $this->as($this->staff, 'POST', '/api/support/organisations/' . $deleted->getId()->toRfc4122() . '/billing/overrides', $this->form(['endsOn' => '2026-12-12']));
        self::assertResponseStatusCodeSame(201);
        $softDelete = static fn (?string $at): int|string => self::em()->getConnection()->executeStatement('UPDATE organisations SET deleted_at = ? WHERE id = ?', [$at, $deleted->getId()->toRfc4122()]);
        $softDelete('2026-12-11 11:00:00');
        self::em()->clear();

        self::mockTime(new DateTimeImmutable('2026-12-13T00:01:00Z'));
        self::assertSame(1, self::service(SupportOverrides::class)->recordLapsed(), 'the live organisation gets its entry');

        $softDelete(null);
        self::em()->clear();
        self::assertSame(1, self::service(SupportOverrides::class)->recordLapsed(), 'the restored one gets its entry on the next run');
        self::assertSame(2, $this->audited(SupportOverrides::LAPSED));
    }

    #[Test]
    public function anOverrideLapsingAfterAnUpgradeToUnlimitedReadsUnlimited(): void
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);
        $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-12']));
        self::service(PlanChanger::class)->change($this->organisation, Plan::Enterprise, 'Ada Okafor', 'Signed');
        self::em()->clear();

        self::mockTime(new DateTimeImmutable('2026-12-13T00:01:00Z'));
        self::assertSame(1, self::service(SupportOverrides::class)->recordLapsed());

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => SupportOverrides::LAPSED]) ?? self::fail('not audited');
        self::assertSame([Str\format('Live events: %d → Unlimited', $plan + 2)], self::service(AuditEntryView::class)->shown($this->owner, 'en', $entry)[0]['changes']);
    }

    #[Test]
    public function anOverrideEndedEarlyGetsNoSecondEntryOnItsDate(): void
    {
        $row = $this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-12']));
        $this->as($this->staff, 'POST', $this->path() . '/' . Type\string()->coerce($row['id']) . '/end', ['reason' => 'Event is over']);
        self::assertResponseIsSuccessful();

        self::mockTime(new DateTimeImmutable('2026-12-13T00:01:00Z'));
        self::assertSame(0, self::service(SupportOverrides::class)->recordLapsed());
        self::assertSame(0, $this->audited(SupportOverrides::LAPSED));
        self::assertSame(1, $this->audited(SupportOverrides::ENDED));
    }

    #[Test]
    public function endNowNeedsAReasonPutsThePlansValueBackAndCancelsTheReminder(): void
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);
        $row = $this->as($this->staff, 'POST', $this->path(), $this->form([]));
        $end = $this->path() . '/' . Type\string()->coerce($row['id']) . '/end';

        $refused = $this->as($this->staff, 'POST', $end, ['reason' => ' ']);
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['reason' => 'Enter the reason.'], $this->violations($refused));
        self::assertSame($plan + 2, $this->allowed());

        $ended = $this->as($this->staff, 'POST', $end, ['reason' => 'Event is over']);
        self::assertResponseIsSuccessful();
        self::assertSame(['by' => 'Ana Lima', 'at' => '2026-12-11T10:42:00+00:00', 'reason' => 'Event is over'], $ended['ended']);
        self::assertSame($plan, $this->allowed());
        self::assertSame(['started' => '2026-12-11 10:42:00', 'ended' => '2026-12-11 10:42:00'], $this->notices(), 'the reminder is cancelled and the owners hear it ended');
        self::assertSame(1, $this->audited('organisation.override_ended'));

        $this->as($this->staff, 'POST', $end, ['reason' => 'Again']);
        self::assertResponseStatusCodeSame(409);
    }

    #[Test]
    public function aValueGroupedAsTheConsoleWritesItIsRead(): void
    {
        $row = $this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '4,000']));
        self::assertResponseStatusCodeSame(201);
        self::assertSame(4000, $row['value']);
    }

    #[Test]
    public function aValueGroupedInSpanishIsReadInSpanish(): void
    {
        self::assertSame(['value'], Vec\keys($this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '4,000']), 'es'))));
        $row = $this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '4.000']), 'es');
        self::assertResponseStatusCodeSame(201);
        self::assertSame(4000, $row['value']);
    }

    #[Test]
    public function aSecondOverrideForTheSameThingIsRefusedUntilTheFirstEnds(): void
    {
        $this->as($this->staff, 'POST', $this->path(), $this->form([]));
        $refused = $this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '50']));
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['what' => 'End the active override first.'], $this->violations($refused));
        self::assertSame(1, $this->audited('organisation.override_added'));
    }

    #[Test]
    public function eachFieldIsRefusedUnderItselfAndNothingIsSaved(): void
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);

        $blank = $this->as($this->staff, 'POST', $this->path(), ['limit' => null, 'feature' => null, 'value' => '', 'endsOn' => '', 'reason' => '']);
        self::assertSame(['what' => 'Pick what to override.', 'endsOn' => 'Enter the date it ends.', 'reason' => 'Enter the reason.'], $this->violations($blank));

        self::assertSame(['value' => 'Enter the new value.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '']))));
        foreach (['12.5', '4.000', '4,000 000', '-4000', '4k'] as $typed) {
            self::assertSame(['value' => 'Enter a whole number.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['value' => $typed]))), $typed);
        }
        self::assertSame(['value' => 'Enter more than the plan’s ' . $plan . '.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['value' => (string) $plan]))), 'equal is not a lift');
        self::assertSame(['value' => 'Enter more than the plan’s ' . $plan . '.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['value' => '0']))));
        self::assertSame(['endsOn' => 'Pick a date from tomorrow, 12 Dec 2026.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-11']))));
        self::assertSame(['endsOn' => 'Pick a date up to 10 Jan 2027, 30 days from today.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2027-01-11']))));
        self::assertSame(['what' => 'Pick what to override.'], $this->violations($this->as($this->staff, 'POST', $this->path(), ['limit' => 'sms', 'value' => '10', 'endsOn' => '2026-12-18', 'reason' => 'x'])));

        self::assertSame(0, $this->audited('organisation.override_added'));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM support_overrides')));
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function windows(): iterable
    {
        yield 'en-GB' => ['en-GB', '12 Dec 2026', '10 Jan 2027'];
        yield 'en-US' => ['en-US', 'Dec 12, 2026', 'Jan 10, 2027'];
        yield 'pt-PT' => ['pt-PT', '12/12/2026', '10/01/2027'];
        yield 'es-ES' => ['es-ES', '12 dic 2026', '10 ene 2027'];
        yield 'fr-FR' => ['fr-FR', '12 déc. 2026', '10 janv. 2027'];
    }

    #[Test]
    #[DataProvider('windows')]
    public function theDaysInARefusalAreWrittenAsTheEndsHelpWritesThem(string $browser, string $first, string $last): void
    {
        $language = Str\slice($browser, 0, 2);
        $translator = self::service(TranslatorInterface::class);

        $early = $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2026-12-11']), $browser));
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['endsOn' => $translator->trans('validation.override_ends_early', ['first' => $first], null, $language)], $early);

        $late = $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form(['endsOn' => '2027-01-11']), $browser));
        self::assertSame(['endsOn' => $translator->trans('validation.override_ends_late', ['last' => $last, 'days' => 30], null, $language)], $late);
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function limits(): iterable
    {
        yield 'en-GB' => ['en-GB', '100,000', '100 GB'];
        yield 'pt-PT' => ['pt-PT', "100\u{A0}000", '100 GB'];
        yield 'pt-BR, numbers follow the language on the page too' => ['pt-BR', "100\u{A0}000", '100 GB'];
        yield 'es-ES' => ['es-ES', '100.000', '100 GB'];
        yield 'fr-FR' => ['fr-FR', "100\u{202F}000", "100\u{202F}Go"];
    }

    #[Test]
    #[DataProvider('limits')]
    public function thePlansLimitInARefusalIsWrittenAsTheValueHelpWritesIt(string $browser, string $emails, string $storage): void
    {
        self::service(PlanChanger::class)->change($this->organisation, Plan::Enterprise, 'Ada Okafor', 'Signed');

        foreach ([[CatalogueLimit::Email, $emails], [CatalogueLimit::StorageBytes, $storage]] as [$limit, $written]) {
            $refused = $this->violations($this->as($this->staff, 'POST', $this->path(), ['limit' => $limit->value, 'value' => '1', 'endsOn' => '2026-12-18', 'reason' => 'Wedding on Saturday'], $browser));
            self::assertResponseStatusCodeSame(422);
            self::assertSame(['value' => self::service(TranslatorInterface::class)->trans('validation.override_value_above', ['plan' => $written], null, Str\slice($browser, 0, 2))], $refused, $limit->value);
        }
    }

    #[Test]
    public function creditsAreABalanceNotACapSoTheyAreNeverOffered(): void
    {
        $form = $this->as($this->staff, 'GET', $this->path());
        $limits = Type\vec(Type\shape(['key' => Type\string()], true))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($form['offered'])['limits']);
        self::assertNotContains('credits', Vec\map($limits, static fn (array $limit): string => $limit['key']));

        $refused = $this->as($this->staff, 'POST', $this->path(), $this->form(['limit' => 'credits', 'value' => '100000']));
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['what' => 'Pick what to override.'], $this->violations($refused));
        self::assertSame(0, $this->audited('organisation.override_added'));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM support_overrides')));
    }

    #[Test]
    public function storageReadsInBytesNowhereTheOwnersOrSupportReadIt(): void
    {
        $plan = $this->planValue(CatalogueLimit::StorageBytes);
        $storage = ['limit' => 'storage_bytes', 'value' => (string) $plan];
        self::assertSame(['value' => 'Enter more than the plan’s 2 GB.'], $this->violations($this->as($this->staff, 'POST', $this->path(), $this->form($storage))));

        $this->as($this->staff, 'POST', $this->path(), $this->form([...$storage, 'value' => '10000000000']));
        self::assertResponseStatusCodeSame(201);

        $override = self::em()->getRepository(SupportOverride::class)->findOneBy([]) ?? self::fail('no override');
        $email = self::service(SupportOverrideNotice::class)->render(
            NotificationChannel::Email,
            new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Funmi Adeyemi', 'en', 'owner@casa.lumen'),
            [SupportOverrideNotice::payload(SupportOverrideNotice::STARTED, $override)],
        );
        self::assertStringContainsString('set Storage for Casa Lumen to 10 GB, until', $email->body);

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => 'organisation.override_added']) ?? self::fail('not audited');
        self::assertContains('Storage: 2 GB → 10 GB', self::service(AuditEntryView::class)->shown($this->owner, 'en', $entry)[0]['changes']);
    }

    #[Test]
    public function aFeatureTheFreePlanHasOffIsTurnedOnAndOneItHasOnIsNotOffered(): void
    {
        self::assertFalse(self::service(Entitlements::class)->of($this->organisation->getId())->unlocks(PlanFeature::Branding));

        $row = $this->as($this->staff, 'POST', $this->path(), ['feature' => 'branding', 'endsOn' => '2026-12-18', 'reason' => 'Launch party']);
        self::assertResponseStatusCodeSame(201);
        self::assertSame(['feature', 'branding', false, true], [$row['kind'], $row['key'], $row['planValue'], $row['value']]);
        self::assertTrue(self::service(Entitlements::class)->of($this->organisation->getId())->unlocks(PlanFeature::Branding));

        $this->as($this->staff, 'POST', $this->path(), $this->form([]));
        self::assertResponseStatusCodeSame(201);
        $overrides = self::em()->getRepository(SupportOverride::class);
        $feature = $overrides->findOneBy(['feature' => PlanFeature::Branding]) ?? self::fail('no feature override');
        $limit = $overrides->findOneBy(['limit' => CatalogueLimit::LiveEvents]) ?? self::fail('no limit override');
        $recipient = new Recipient(NotificationAudienceKind::Member, $this->owner->getId(), 'Funmi Adeyemi', 'en', 'owner@casa.lumen');
        foreach ([SupportOverrideNotice::STARTED, SupportOverrideNotice::ENDING, SupportOverrideNotice::ENDED] as $sent) {
            foreach ([[$feature, '.after.feature'], [$limit, '.after']] as [$override, $after]) {
                $body = self::service(SupportOverrideNotice::class)->render(NotificationChannel::Email, $recipient, [SupportOverrideNotice::payload($sent, $override)])->body;
                self::assertStringContainsString(self::service(UserMailer::class)->line('supportOverride.' . $sent . $after, 'en'), $body, $sent . $after);
            }
        }
    }

    #[Test]
    public function guestDataDeletionIsNeverOfferedToAnOrganisationNeverOnEnterpriseSinceItsPlanAlreadyErasesItsGuests(): void
    {
        self::assertNotContains('guest_data_deletion', $this->offeredFeatures());

        $refused = $this->as($this->staff, 'POST', $this->path(), ['feature' => 'guest_data_deletion', 'endsOn' => '2026-12-18', 'reason' => 'A claim on Saturday']);
        self::assertResponseStatusCodeSame(422);
        self::assertSame(['what' => 'Pick what to override.'], $this->violations($refused));
        self::assertSame(0, $this->audited('organisation.override_added'));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM support_overrides')));
        self::assertSame([], $this->notices());
    }

    #[Test]
    public function anOrganisationThatHasLeftEnterpriseIsStillOfferedGuestDataDeletion(): void
    {
        foreach ([Plan::Enterprise, Plan::Free] as $plan) {
            self::service(PlanChanger::class)->change($this->organisation, $plan, 'Ada Okafor', 'Signed, then ended');
        }

        self::assertContains('guest_data_deletion', $this->offeredFeatures());

        $row = $this->as($this->staff, 'POST', $this->path(), ['feature' => 'guest_data_deletion', 'endsOn' => '2026-12-18', 'reason' => 'A claim on Saturday']);
        self::assertResponseStatusCodeSame(201);
        self::assertSame(['feature', 'guest_data_deletion'], [$row['kind'], $row['key']]);
    }

    #[Test]
    public function anUpgradeDuringAnOverrideGetsTheNewPlansHigherValue(): void
    {
        $free = $this->planValue(CatalogueLimit::Email);
        $this->as($this->staff, 'POST', $this->path(), ['limit' => 'email', 'value' => (string) ($free + 1), 'endsOn' => '2026-12-18', 'reason' => 'Invitations going out']);
        self::assertSame($free + 1, $this->terms()->limit(CatalogueLimit::Email)->allowance->amount);

        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::service(SubscriptionChanger::class)->changePlan($subscription, Plan::Enterprise, SubscriptionSource::Manual, ChangedBy::staff('Ada Okafor', 'Signed'));
        self::em()->flush();
        $enterprise = $this->planValue(CatalogueLimit::Email);
        self::assertGreaterThan($free + 1, $enterprise);

        self::assertSame($enterprise, $this->terms()->limit(CatalogueLimit::Email)->allowance->amount);
        $form = $this->as($this->staff, 'GET', $this->path());
        $active = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($form['active']);
        self::assertSame($enterprise, $active[0]['planValue'], 'the row reads the current plan’s value');
    }

    #[Test]
    public function aCustomerAndStaffWithoutTheBillingPermissionFindNothing(): void
    {
        $other = $this->account('kemi@soirely.test', 'Kemi Bello');
        self::onboard($other, withOrganisation: false);

        foreach ([$this->owner, $other] as $who) {
            $this->as($who, 'GET', $this->path());
            self::assertResponseStatusCodeSame(404);
            $this->as($who, 'POST', $this->path(), $this->form([]));
            self::assertResponseStatusCodeSame(404);
        }

        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM support_overrides')));
    }

    /**
     * @param array<string, string> $changes
     *
     * @return array<string, ?string>
     */
    private function form(array $changes): array
    {
        $plan = $this->planValue(CatalogueLimit::LiveEvents);

        return [...['limit' => 'live_events', 'value' => (string) ($plan + 2), 'endsOn' => '2026-12-18', 'reason' => 'Wedding on Saturday'], ...$changes];
    }

    /** @return list<string> */
    private function offeredFeatures(): array
    {
        $form = $this->as($this->staff, 'GET', $this->path());
        self::assertResponseIsSuccessful();

        return Type\vec(Type\string())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($form['offered'])['features']);
    }

    private function planValue(CatalogueLimit $limit): int
    {
        return self::service(SupportOverrides::class)->planTermsOf($this->organisation)->limit($limit)->allowance->amount ?? self::fail('the plan caps it');
    }

    private function allowed(): ?int
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');

        return Type\nullable(Type\int())->coerce(self::service(HardLimits::class)->standing($organisation, CatalogueLimit::LiveEvents, null)['allowed']);
    }

    private function terms(): PlanTerms
    {
        return self::service(Entitlements::class)->of($this->organisation->getId())->terms;
    }

    /** @return array<string, string> each owner email queued, by kind, at when it is due */
    private function notices(): array
    {
        $rows = self::em()->getConnection()->fetchAllAssociative(
            "SELECT payload->>'email' AS email, to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') AS due FROM scheduled_notifications WHERE type = :type AND status = 'pending' ORDER BY due_at, payload->>'email' DESC",
            ['type' => SupportOverrideNotice::NAME],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [Type\string()->coerce($row['email']), Type\string()->coerce($row['due'])]));
    }

    private function audited(string $action): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = ?', [$action]));
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, string>
     */
    private function violations(array $body): array
    {
        return Dict\from_entries(Vec\map(
            Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($body['violations'] ?? null),
            static fn (array $violation): array => [$violation['propertyPath'], $violation['message']],
        ));
    }

    private function path(): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/overrides';
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null, string $language = 'en'): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => $language,
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: null === $body ? null : Json\encode($body));
        $content = $this->client->getResponse()->getContent();

        return '' === $content || false === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }
}
