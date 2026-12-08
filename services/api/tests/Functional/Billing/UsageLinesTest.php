<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\SubscriptionPeriods;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Billing\Meter\UsagePublisher;
use App\Domain\Billing\Meter\UsageReader;
use App\Domain\Billing\Meter\UsageWarnings;
use App\Domain\Billing\Entitlements;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\UsageRecord;
use App\Enum\CataloguePart;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Enum\UsagePayer;
use App\Enum\WhatsAppCategory;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\Double\RecordingLogger;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-134121: the SMS parts and WhatsApp messages sent beyond the plan, line by line, adding up to the row, never by their credits. */
final class UsageLinesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string MIGRATION = 'DoctrineMigrations\Version20261208220000';

    private MockClock $clock;
    private UsageMeter $meter;
    private Uuid $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        $this->clock = new MockClock('2026-11-24 10:00:00', 'UTC');
        self::mockTime($this->clock->now());
        $this->meter = new UsageMeter(
            self::em(),
            self::service(SubscriptionRepository::class),
            self::service(SubscriptionPeriods::class),
            self::service(Catalogue::class),
            self::service(UnitPricer::class),
            self::service(UsagePublisher::class),
            self::service(UsageWarnings::class),
            $this->clock,
            new RecordingLogger(),
            new CreditLedger(self::em()->getConnection(), $this->clock),
        );
        $owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        self::onboard($owner, withOrganisation: false);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($owner));
        $this->organisation = self::service(OrganisationFounder::class)->found($owner, 'Ire Events', 'NG', 'Africa/Lagos')->getId();
        self::em()->flush();
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET period_start = ? WHERE organisation_id = ?', ['2026-11-01 09:00:00', $this->organisation->toRfc4122()]);
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 100000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->toRfc4122()],
        );
        self::em()->clear();
    }

    /** @return iterable<string, array{UsageKind, UsageLine}> */
    public static function eachLineOnEachRow(): iterable
    {
        foreach ([UsageKind::Sms, UsageKind::WhatsApp] as $kind) {
            foreach (UsageLine::cases() as $line) {
                yield $kind->value . ' ' . $line->value => [$kind, $line];
            }
        }
    }

    #[Test]
    #[DataProvider('eachLineOnEachRow')]
    public function aPaidMessageCountsInItsLineAndNoOther(UsageKind $kind, UsageLine $line): void
    {
        $this->send($kind, $line, 'message-1');

        $lines = $this->lines($kind);
        self::assertSame(1, $lines[$line->value]);
        self::assertSame(1, Math\sum(Vec\values($lines)), 'every other line at 0');
        self::assertSame(0, Math\sum(Vec\values($this->lines(UsageKind::Sms === $kind ? UsageKind::WhatsApp : UsageKind::Sms))), 'nothing under the other row');
    }

    #[Test]
    public function theLinesComeInTheOrderOfTheAcAndAddUpToTheRow(): void
    {
        $this->send(UsageKind::Sms, UsageLine::Guests, 'invitation-1');
        $this->send(UsageKind::Sms, UsageLine::Guests, 'invitation-2');
        $this->send(UsageKind::Sms, UsageLine::Briefing, 'briefing-1');
        $this->send(UsageKind::Sms, UsageLine::Cues, 'cue-1');
        $this->send(UsageKind::WhatsApp, UsageLine::Reminders, 'reminder-1');

        foreach ([UsageKind::Sms, UsageKind::WhatsApp] as $kind) {
            $lines = $this->lines($kind);
            self::assertSame(['guests', 'reminders', 'cues', 'staff_link', 'briefing', 'other'], Vec\keys($lines));
            self::assertSame($this->row($kind), Math\sum(Vec\values($lines)), $kind->value);
        }
    }

    #[Test]
    public function aThreePartTextToNigeriaCountsThreeNeverItsCredits(): void
    {
        $three = $this->send(UsageKind::Sms, UsageLine::StaffLink, 'long', 3);

        self::assertSame(186, $three->getCreditsTaken());
        self::assertSame([3, 3], [$this->lines(UsageKind::Sms)['staff_link'], $this->row(UsageKind::Sms)]);
    }

    #[Test]
    public function aPartSoirelyAbsorbedPastItsHoldCounts(): void
    {
        $hold = $this->meter->reserve($this->organisation, new MeteredUse(UsageKind::Sms, 1, 'NG', line: UsageLine::Guests));
        $record = $this->meter->settle($hold->reservationId, 'grew', new MeteredUse(UsageKind::Sms, 3, 'NG', line: UsageLine::Guests));

        self::assertSame(62, $record->getCreditsTaken(), 'two parts absorbed');
        self::assertSame([3, 3], [$this->lines(UsageKind::Sms)['guests'], $this->row(UsageKind::Sms)]);
    }

    #[Test]
    public function aPartThePlanIncludedIsNotCounted(): void
    {
        $this->includeSms(1);

        $this->send(UsageKind::Sms, UsageLine::Briefing, 'two-parts', 2);

        self::assertSame([1, 1], [$this->lines(UsageKind::Sms)['briefing'], $this->row(UsageKind::Sms)]);
    }

    #[Test]
    public function aCreditBackComesOffTheLineOfTheMessageItCorrects(): void
    {
        $sent = $this->send(UsageKind::Sms, UsageLine::Reminders, 'reminder-1', 2);
        $this->send(UsageKind::Sms, UsageLine::Guests, 'message-1');
        $corrected = self::em()->find(UsageRecord::class, $sent->getId()) ?? self::fail('the record is gone');

        $back = new UsageRecord(
            $corrected->getOrganisation(),
            $corrected->getBillingAccount(),
            UsageKind::Sms,
            'credit-back-1',
            $corrected->getQuantity(),
            $corrected->getCountry(),
            null,
            $this->clock->now(),
            $corrected->getPeriodStart(),
            UsagePayer::Credits,
            0,
            -$corrected->getCreditsTaken(),
            $corrected->getUnitCostVersion(),
            $corrected->getCreditsPerUnit(),
            null,
            false,
            UsageLine::Other,
            $corrected,
        );
        self::em()->persist($back);
        self::em()->flush();

        $lines = $this->lines(UsageKind::Sms);
        self::assertSame(UsageLine::Reminders, $back->getLine());
        self::assertSame([0, 0], [$lines['reminders'], $lines['other']]);
        self::assertGreaterThan(0, $lines['guests']);
    }

    #[Test]
    public function aMessageMeteredBeforeTheLinesCountsInItsMessagesLineAndUnderOtherOnceItIsGone(): void
    {
        $kept = $this->send(UsageKind::Sms, UsageLine::Other, 'placeholder-kept');
        $gone = $this->send(UsageKind::Sms, UsageLine::Other, 'placeholder-gone', 2);
        $connection = self::em()->getConnection();
        $scheduled = Uuid::v7()->toRfc4122();
        $delivery = Uuid::v7()->toRfc4122();
        $connection->executeStatement(<<<'SQL'
            INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
            VALUES (?, 'guests.answer_reminder', 'reminder', 'reminder', '{}', '2026-11-24 10:00:00', '{}', '{}', 1, 'fanned_out', '2026-11-24 10:00:00')
            SQL, [$scheduled]);
        $connection->executeStatement(<<<'SQL'
            INSERT INTO notification_deliveries (id, scheduled_notification_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, created_at)
            VALUES (?, ?, 'guests.answer_reminder', 'reminder', 'guest', ?, 'sms', 1, 'sent', '2026-11-24 10:00:00', '2026-11-24 10:00:00', '2026-11-24 10:00:00')
            SQL, [$delivery, $scheduled, Uuid::v7()->toRfc4122()]);
        $connection->executeStatement('UPDATE usage_records SET idempotency_key = ? WHERE id = ?', [$delivery, $kept->getId()->toRfc4122()]);
        $connection->executeStatement('UPDATE usage_records SET idempotency_key = ? WHERE id = ?', [Uuid::v7()->toRfc4122(), $gone->getId()->toRfc4122()]);
        $connection->executeStatement('ALTER TABLE usage_records DROP line');
        $connection->executeStatement('ALTER TABLE usage_reservations DROP line');

        $this->migrate();

        $lines = $this->lines(UsageKind::Sms);
        self::assertSame([1, 2], [$lines['reminders'], $lines['other']]);
        self::assertSame($this->row(UsageKind::Sms), Math\sum(Vec\values($lines)));
    }

    /** @param int<1, max> $quantity */
    private function send(UsageKind $kind, UsageLine $line, string $key, int $quantity = 1): UsageRecord
    {
        $use = UsageKind::Sms === $kind
            ? new MeteredUse(UsageKind::Sms, $quantity, 'NG', line: $line)
            : new MeteredUse(UsageKind::WhatsApp, $quantity, 'NG', WhatsAppCategory::Utility, line: $line);
        $hold = $this->meter->reserve($this->organisation, $use);

        return $this->meter->settle($hold->reservationId, $key, $use);
    }

    /** @return array<string, int> */
    private function lines(UsageKind $kind): array
    {
        $reader = self::service(UsageReader::class);

        return $reader->lines($this->organisation, $reader->read($this->organisation, $this->clock->now())->period, $kind);
    }

    private function row(UsageKind $kind): int
    {
        $this->client->request('GET', '/api/orgs/' . $this->organisation->toRfc4122() . '/billing/usage');
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\shape([$kind->value => Type\shape(['fromCredits' => Type\int()], true)], true))[$kind->value]['fromCredits'];
    }

    private function includeSms(int $segments): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('The first plans version is missing.');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $limits = Type\dict(Type\string(), Type\mixed())->coerce($terms['free']['limits']);
        $limits['sms'] = ['kind' => 'metered', 'amount' => $segments];
        $terms['free']['limits'] = $limits;
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, '2026-11-24', $terms, 'SMS included, for a test', 'Ada at Soirely'), null, 'SMS included, for a test', 'Ada at Soirely');
        self::service(Entitlements::class)->forget($this->organisation);
        self::em()->clear();
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::em()->getConnection()->executeStatement($query->getStatement());
        }

        self::em()->clear();
    }
}
