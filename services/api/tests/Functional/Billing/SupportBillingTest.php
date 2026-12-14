<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\EventType;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SupportPermission;
use App\Integrations\Paddle\PaddleApi;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\ScriptedPaymentProvider;
use App\Tests\Traits\OffersEnterpriseTrials;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** sc-3952: support sees an organisation's billing, one read per card, for staff with the billing permission only, and reading it changes nothing. */
final class SupportBillingTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private User $staff;
    private Organisation $organisation;
    private ScriptedPaymentProvider $provider;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->provider = new ScriptedPaymentProvider();
        self::getContainer()->set(PaddleApi::class, $this->provider);
        self::mockTime(new DateTimeImmutable('2026-10-01T12:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'US', 'UTC');
        $this->staff = $this->account('ana@soirely.test', 'Ana Lima');
        self::onboard($this->staff, withOrganisation: false);
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function anEnterpriseOrganisationOnPaddleShowsEveryCard(): void
    {
        $subscription = $this->subscription();
        self::service(SubscriptionChanger::class)->changePlan($subscription, Plan::Enterprise, SubscriptionSource::Paddle, ChangedBy::staff('Ada Okafor', 'Ticket 4127'));
        self::em()->getConnection()->executeStatement("UPDATE subscriptions SET external_ref = 'sub_01' WHERE id = ?", [$subscription->getId()->toRfc4122()]);
        $account = $subscription->getBillingAccount();
        $account->setProviderCustomerRef('ctm_01');
        $invoice = $this->invoice($subscription);
        self::service(CreditLedger::class)->write($account->getId(), $this->organisation->getId(), CreditLedgerKind::Bought, 5000, 'bought/pack-1', new DateTimeImmutable('2026-11-10T10:00:00Z'));
        $this->total('2026-10-01 12:00:00', 'storage_bytes', 17_100_000_000);
        $this->total('2026-10-01 12:00:00', 'email', 18_902);
        $this->total('2026-11-01 12:00:00', 'storage_bytes', 18_400_000_000);
        $this->total('2026-11-01 12:00:00', 'email', 12_480);
        self::mockTime(new DateTimeImmutable('2026-11-15T09:00:00Z'));
        self::offerEnterpriseTrialsNow();
        $audited = $this->audited();
        $this->signIn($this->staff);

        self::assertSame(['organisation' => ['id' => $this->organisationId(), 'name' => 'Ìrè Events'], 'staff' => 'Ana Lima'], $this->read(''));

        $card = $this->read('/subscription');
        self::assertSame('enterprise', $card['plan']);
        self::assertSame('active', $card['status']);
        self::assertSame('paddle', $card['source']);
        $change = Type\shape(['kind' => Type\string(), 'from' => Type\nullable(Type\string()), 'to' => Type\nullable(Type\string()), 'agent' => Type\mixed()], true)->coerce(Type\vec(Type\mixed())->coerce($card['history'])[0]);
        self::assertSame(['plan', 'free', 'enterprise', ['name' => 'Ada Okafor', 'reason' => 'Ticket 4127']], [$change['kind'], $change['from'], $change['to'], $change['agent']]);

        self::assertSame(['currency' => 'USD', 'contactEmail' => 'owner@ire.events', 'organisations' => [['id' => $this->organisationId(), 'name' => 'Ìrè Events']]], $this->read('/account'));

        self::assertSame([
            'source' => 'paddle',
            'customerRef' => 'ctm_01',
            'subscriptionRef' => 'sub_01',
            'paddleUrl' => 'https://sandbox-vendors.paddle.com/subscriptions-v2/sub_01',
        ], $this->read('/rail'));

        $invoices = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->read('/invoices')['invoices']);
        self::assertSame(['2026-10-0291', ['amount' => 24900, 'currency' => 'USD'], 'paid'], [$invoices[0]['number'], $invoices[0]['total'], $invoices[0]['status']]);

        $this->client->request('GET', $this->path('/invoices/' . $invoice . '/pdf'));
        self::assertResponseIsSuccessful();
        self::assertSame(['url' => 'https://paddle.test/invoices/inv.pdf'], $this->body());
        self::assertContains('invoicePdf txn_1', $this->provider->asked);

        $usage = $this->read('/usage');
        self::assertSame(['start' => '2026-10-01T12:00:00+00:00', 'end' => '2026-11-01T12:00:00+00:00'], $usage['last']);
        $kinds = $this->kinds($usage);
        self::assertSame([12_480, 18_902], [$kinds['email']['now'], $kinds['email']['last']]);
        self::assertSame([18_400_000_000, 17_100_000_000], [$kinds['storage_bytes']['now'], $kinds['storage_bytes']['last']], 'storage\'s last period is the last measurement taken in it');
        self::assertSame([null, null], [$kinds['sms']['nowLimit'], $kinds['whatsapp']['lastLimit']], 'paid in credits');

        $credits = $this->read('/credits');
        self::assertSame([['key' => Type\string()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($credits['lines'])[0]['key']), 'kind' => 'bought', 'credits' => 5000, 'at' => '2026-11-10T10:00:00+00:00', 'channel' => null, 'units' => null, 'creditBack' => null, 'corrects' => null]], $credits['lines']);

        self::assertSame(['held' => []], $this->read('/held'));
        self::assertSame($audited, $this->audited(), 'reading the page adds nothing to the Audit log');
    }

    #[Test]
    public function aFreeOrganisationOnManualShowsItsPaddleCustomerWithNoLinkAndALastPeriodNotMeasured(): void
    {
        $account = $this->subscription()->getBillingAccount();
        $account->setProviderCustomerRef('ctm_02');
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2026-10-20T09:00:00Z'));
        self::offerEnterpriseTrialsNow();
        $this->signIn($this->staff);

        $card = $this->read('/subscription');
        self::assertSame(['free', 'manual', null, null], [$card['plan'], $card['source'], $card['interval'], $card['periodEnd']]);
        self::assertSame(['source' => 'manual', 'customerRef' => 'ctm_02', 'subscriptionRef' => null, 'paddleUrl' => null], $this->read('/rail'));
        self::assertSame([], $this->read('/invoices')['invoices']);

        $usage = $this->read('/usage');
        self::assertSame(['start' => '2026-09-01T12:00:00+00:00', 'end' => '2026-10-01T12:00:00+00:00'], $usage['last'], 'the period before the subscription began');
        $kinds = $this->kinds($usage);
        self::assertNull($kinds['storage_bytes']['last'], 'Not measured');
        self::assertSame(0, $kinds['email']['last']);

        self::assertSame(['balance' => 0, 'timeZone' => 'UTC', 'approvalAbove' => 10_000, 'lines' => [], 'awaiting' => []], $this->read('/credits'));
    }

    #[Test]
    public function heldMessagesAreThisOrganisationsTextsAndWhatsAppMessagesStillWaitingForCreditsCountedByEventAndChannel(): void
    {
        $party = $this->event($this->organisation, 'End of year party');
        $this->delivery($party, 'whatsapp', 'pending', 'credits', '2026-10-01 08:00:00');
        $this->delivery($party, 'whatsapp', 'pending', 'credits', '2026-10-01 08:01:00');
        $this->delivery($party, 'sms', 'pending', 'credits', '2026-10-01 08:02:00');
        $this->delivery($party, 'sms', 'sent', 'credits', '2026-10-01 07:00:00');
        $this->delivery($party, 'sms', 'pending', 'quiet_hours', '2026-10-01 07:00:00');
        $this->delivery($party, 'email', 'pending', 'credits', '2026-10-01 07:00:00');
        $this->delivery($this->event($this->otherOrganisation(), 'Someone else’s wedding'), 'whatsapp', 'pending', 'credits', '2026-10-01 06:00:00');
        $this->signIn($this->staff);

        self::assertSame(['held' => [
            ['eventId' => $party, 'event' => 'End of year party', 'channel' => 'whatsapp', 'count' => 2],
            ['eventId' => $party, 'event' => 'End of year party', 'channel' => 'sms', 'count' => 1],
        ]], $this->read('/held'), 'not what was sent, held for another reason, an email, or another organisation\'s');
    }

    #[Test]
    public function anInvoiceOfAnotherOrganisationsAccountIsNotFoundOnThisOnesPage(): void
    {
        $theirs = $this->invoice(self::service(SubscriptionRepository::class)->findCurrentOf($this->otherOrganisation()->getId()));
        $this->signIn($this->staff);

        foreach ([$theirs, Uuid::v4()->toRfc4122(), 'not-an-id'] as $invoice) {
            $this->client->request('GET', $this->path('/invoices/' . $invoice . '/pdf'));
            self::assertResponseStatusCodeSame(404);
        }

        self::assertNotContains('invoicePdf txn_1', $this->provider->asked);
    }

    #[Test]
    public function anIdNamingNoOrganisationIsNotFoundForStaff(): void
    {
        $this->signIn($this->staff);

        foreach (['', '/subscription', '/usage', '/held'] as $card) {
            $this->client->request('GET', '/api/support/organisations/' . Uuid::v4()->toRfc4122() . '/billing' . $card);
            self::assertResponseStatusCodeSame(404);
            self::assertSame('unknown', $this->body()['organisation'] ?? null, $card);
        }
    }

    #[Test]
    public function aCustomerAndStaffWithoutThePermissionFindNothing(): void
    {
        $other = $this->account('kemi@soirely.test', 'Kemi Bello');
        self::onboard($other, withOrganisation: false);
        $invoice = $this->invoice($this->subscription());

        foreach ([$this->owner, $other] as $who) {
            $this->signIn($who);

            foreach (['', '/subscription', '/account', '/rail', '/invoices', '/usage', '/credits', '/held', '/invoices/' . $invoice . '/pdf'] as $card) {
                $this->client->request('GET', $this->path($card));
                self::assertResponseStatusCodeSame(404);
                self::assertArrayNotHasKey('organisation', $this->body(), 'nothing says the organisation exists');
            }
        }
    }

    /** @return array<string, array<string, mixed>> */
    private function kinds(array $usage): array
    {
        $kinds = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($usage['kinds']);

        return Dict\associate(Vec\map($kinds, static fn (array $kind): string => Type\string()->coerce($kind['kind'])), $kinds);
    }

    private function total(string $periodStart, string $kind, int $used): void
    {
        self::em()->getConnection()->executeStatement(
            'INSERT INTO usage_totals (organisation_id, period_start, kind, used, included_used, included_held, credits_taken) VALUES (?, ?, ?, ?, 0, 0, 0)',
            [$this->organisationId(), $periodStart, $kind, $used],
        );
    }

    private function invoice(Subscription $subscription): string
    {
        $invoice = new Invoice($subscription->getBillingAccount(), 'txn_1', '2026-10-0291', new DateTimeImmutable('2026-10-14T00:00:00Z'), 24900, 'USD', InvoiceStatus::Paid, new DateTimeImmutable('2026-10-14T00:00:00Z'));
        self::em()->persist($invoice);
        self::em()->flush();

        return $invoice->getId()->toRfc4122();
    }

    private function otherOrganisation(): Organisation
    {
        $owner = $this->account('tunde@lagos.events', 'Tunde Bakare');
        self::onboard($owner, withOrganisation: false);

        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Lagos Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function event(Organisation $organisation, string $name): string
    {
        $event = new Event($organisation, $name, EventType::Wedding, new DateTimeImmutable('2026-12-19 14:00:00'), new DateTimeImmutable('2026-12-19 22:00:00'), 'USD');
        self::em()->persist($event);
        self::em()->flush();

        return $event->getId()->toRfc4122();
    }

    private function delivery(string $event, string $channel, string $status, string $held, string $at): void
    {
        self::em()->getConnection()->executeStatement(
            <<<'SQL'
                WITH s AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
                    VALUES (gen_random_uuid(), 'guest.message', :source, :source, '{}', :at, '{}', '{}', 0, 'fanned_out', :at)
                    RETURNING id
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, held, due_at, next_attempt_at, attempts, created_at)
                SELECT gen_random_uuid(), s.id, :event, 'guest.message', :source, 'guest', gen_random_uuid(), :channel, 0, :status, :held, :at, :at, 0, :at FROM s
                SQL,
            ['source' => Uuid::v7()->toRfc4122(), 'event' => $event, 'channel' => $channel, 'status' => $status, 'held' => $held, 'at' => $at],
        );
    }

    private function audited(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries'));
    }

    private function subscription(): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private function organisationId(): string
    {
        return $this->organisation->getId()->toRfc4122();
    }

    /** @return array<string, mixed> */
    private function read(string $card): array
    {
        $this->client->request('GET', $this->path($card));
        self::assertResponseIsSuccessful();
        $body = $this->body();
        $fixture = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(File\read(\dirname(__DIR__, 2) . '/Fixtures/SupportBilling/cards.json')));
        // The web client's parsers are tested against this fixture, so a card it no longer matches is a client reading a shape the API does not send.
        self::assertFits($fixture['' === $card ? 'organisation' : Str\strip_prefix($card, '/')] ?? null, $body, $card);

        return $body;
    }

    /** The same keys at every level, and the same type wherever both hold a value: an empty list or a null in the answer fits any. */
    private static function assertFits(mixed $fixture, mixed $answer, string $at): void
    {
        if (null === $answer || [] === $answer) {
            return;
        }

        if (\is_array($fixture) && \is_array($answer)) {
            if (\array_is_list($fixture)) {
                self::assertTrue(\array_is_list($answer), $at);
                self::assertFits($fixture[0] ?? null, $answer[0], $at . '[0]');

                return;
            }

            self::assertSame(Vec\keys($fixture), Vec\keys($answer), $at);

            foreach ($answer as $key => $value) {
                self::assertFits($fixture[$key], $value, $at . '.' . $key);
            }

            return;
        }

        self::assertSame(\get_debug_type($fixture), \get_debug_type($answer), $at);
    }

    /** @return array<string, mixed> */
    private function body(): array
    {
        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $card): string
    {
        return '/api/support/organisations/' . $this->organisationId() . '/billing' . $card;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
