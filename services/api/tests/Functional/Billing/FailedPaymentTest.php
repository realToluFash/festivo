<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\BillingStatusNotice;
use App\Domain\Billing\Command\EndReadOnlyCommand;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\StatusChangeEffects;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Organisation\Http\OrganisationSerialiser;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use App\Tests\Double\ScriptedPaymentProvider;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\Persistence\ManagerRegistry;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Ref;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

/** sc-3937: a failed payment makes new work wait and never touches a live event; paying ends it, and 30 days read-only end in Free with nothing deleted. */
final class FailedPaymentTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private const string OPEN = '2030-11-14T18:42:00+00:00';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function aFailedRenewalIsPastDueAuditedWithTheEventAndEmailedToBillingReadWithTheDayItBecomesReadOnly(): void
    {
        $this->deliver($this->subscriptionEvent('evt_created', 'subscription.created', '2027-01-31T09:00:00Z', 'active'));
        $this->deliver($this->subscriptionEvent('evt_past_due', 'subscription.past_due', '2027-02-28T09:00:00Z', 'past_due'));

        self::assertSame(SubscriptionStatus::PastDue, $this->subscription()->getStatus());
        self::assertSame(['evt_past_due'], $this->audited());
        self::assertSame([['past_due', null, '2027-03-14T09:00:00+00:00']], $this->notices());
        self::assertSame(
            ['status' => 'past_due', 'retryAt' => null, 'readOnlyAt' => '2027-03-14T09:00:00+00:00'],
            Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce(self::service(OrganisationSerialiser::class)->organisation($this->organisation())['subscription'] ?? null), ['status', 'retryAt', 'readOnlyAt']),
            'the 14 days are the catalogue\'s, from the first failure',
        );
        self::assertSame([], $this->refusedOrNot('POST', $this->eventsPath(), $this->newEvent()), 'past due refuses nothing');
    }

    #[Test]
    public function paddlesPauseAfterItsRetriesIsReadOnlyAndOnlyACompletedPaymentIsActiveAgainEachLineAuditedAndEmailedOnce(): void
    {
        $this->deliver($this->subscriptionEvent('evt_created', 'subscription.created', '2027-01-31T09:00:00Z', 'active'));
        $this->deliver($this->subscriptionEvent('evt_past_due', 'subscription.past_due', '2027-02-28T09:00:00Z', 'past_due'));
        $this->deliver($this->subscriptionEvent('evt_paused', 'subscription.paused', '2027-03-14T09:00:00Z', 'paused'));
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        self::assertEquals(new DateTimeImmutable('2027-03-14T09:00:00Z'), $this->subscription()->getReadOnlySince());

        $this->deliver($this->transactionEvent('evt_paid_before', '2027-03-13T09:00:00Z', 'subscription_recurring'));
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus(), 'a payment from before the pause, delivered late');

        $this->deliver($this->subscriptionEvent('evt_resumed', 'subscription.resumed', '2027-03-20T09:00:00Z', 'active'));
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus(), 'resumed is not paid');

        $this->deliver($this->transactionEvent('evt_paid', '2027-03-20T09:00:05Z', 'subscription_recurring'));

        $subscription = $this->subscription();
        self::assertSame(SubscriptionStatus::Active, $subscription->getStatus());
        self::assertNull($subscription->getPastDueSince());
        self::assertNull($subscription->getReadOnlySince());
        self::assertSame(['evt_past_due', 'evt_paused', 'evt_paid'], $this->audited());
        self::assertSame(['past_due', 'read_only', 'active'], Vec\map($this->notices(), static fn (array $notice): string => $notice[0]));
        self::assertSame(
            [['evt_past_due', 'active', 'past_due'], ['evt_paused', 'past_due', 'read_only'], ['evt_paid', 'read_only', 'active']],
            Type\vec(Type\shape([0 => Type\string(), 1 => Type\string(), 2 => Type\string()]))->coerce(self::connection()->fetchAllNumeric("SELECT actor_label, from_value, to_value FROM subscription_changes WHERE kind = 'status' ORDER BY occurred_at")),
        );
    }

    #[Test]
    public function updatePaymentMethodWhileReadOnlyResumesThePausedSubscriptionOpensThePageForItsChargeAndStaysReadOnlyUntilItIsPaid(): void
    {
        $this->deliver($this->subscriptionEvent('evt_created', 'subscription.created', '2027-01-31T09:00:00Z', 'active'));
        $this->deliver($this->subscriptionEvent('evt_past_due', 'subscription.past_due', '2027-02-28T09:00:00Z', 'past_due'));
        $this->deliver($this->subscriptionEvent('evt_paused', 'subscription.paused', '2027-03-14T09:00:00Z', 'paused'));
        self::mockTime(new DateTimeImmutable('2027-03-20T09:00:00Z'));
        $resumed = $this->subscriptionEvent('evt_resumed', 'subscription.resumed', '2027-03-20T09:00:00Z', 'active')['data'];
        $sent = $this->paddle(['data' => $resumed], ['data' => ['id' => 'txn_new_method']]);

        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/payment-method');

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(['checkout' => ['transactionId' => 'txn_new_method']], $body);
        self::assertSame([
            ['POST /subscriptions/sub_1/resume', ['effective_from' => 'immediately', 'on_resume' => 'start_new_billing_period']],
            ['GET /subscriptions/sub_1/update-payment-method-transaction', null],
        ], $sent->value, 'resumed before the page, which Paddle opens only for an active or past-due subscription');

        $readOnly = [403, ErrorCode::BillingReadOnly->type(), 'Ìrè Events is read-only until the payment is made.'];
        $stillReadOnly = function (string $after): void {
            self::em()->clear();
            $subscription = $this->subscription();
            self::assertSame(SubscriptionStatus::ReadOnly, $subscription->getStatus(), $after);
            self::assertEquals(new DateTimeImmutable('2027-03-14T09:00:00Z'), $subscription->getReadOnlySince(), $after . ': the 30 days to Free run on');
            self::assertEquals(new DateTimeImmutable('2027-02-28T09:00:00Z'), $subscription->getPastDueSince(), $after);
            self::assertSame(['past_due', 'read_only'], Vec\map($this->notices(), static fn (array $notice): string => $notice[0]), $after . ': nothing emailed');
        };
        $stillReadOnly('the click');
        self::assertSame($readOnly, $this->refusedOrNot('POST', $this->eventsPath(), $this->newEvent()), 'nothing is paid yet');

        $this->deliver($this->subscriptionEvent('evt_resumed', 'subscription.resumed', '2027-03-20T09:00:00Z', 'active'));
        $stillReadOnly('Paddle\'s resumed');
        $this->deliver($this->subscriptionEvent('evt_charge_failed', 'subscription.past_due', '2027-03-20T09:00:10Z', 'past_due'));
        $stillReadOnly('the old card failing the new period\'s charge');
        $this->deliver($this->transactionEvent('evt_method_saved', '2027-03-20T09:01:00Z', 'subscription_payment_method_change'));
        $stillReadOnly('a payment method saved at no charge');
        self::assertSame($readOnly, $this->refusedOrNot('POST', $this->eventsPath(), $this->newEvent()), 'still nothing paid');

        $this->deliver($this->transactionEvent('evt_paid', '2027-03-20T09:01:05Z', 'subscription_recurring'));

        $subscription = $this->subscription();
        self::assertSame(SubscriptionStatus::Active, $subscription->getStatus());
        self::assertNull($subscription->getReadOnlySince());
        self::assertSame(['past_due', 'read_only', 'active'], Vec\map($this->notices(), static fn (array $notice): string => $notice[0]), 'Paid. Thank you., once');
        self::assertSame([], $this->refusedOrNot('POST', $this->eventsPath(), $this->newEvent()), 'everything works again');

        $this->deliver($this->subscriptionEvent('evt_failed_before_paid', 'subscription.past_due', '2027-03-20T09:00:30Z', 'past_due'));
        self::em()->clear();
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus(), 'a failure from before the payment, delivered after it');
        self::assertSame(['past_due', 'read_only', 'active'], Vec\map($this->notices(), static fn (array $notice): string => $notice[0]), 'no failed-payment email after Paid');
    }

    #[Test]
    public function updatePaymentMethodWhilePastDueOpensThePageAndResumesNothing(): void
    {
        $this->deliver($this->subscriptionEvent('evt_created', 'subscription.created', '2027-01-31T09:00:00Z', 'active'));
        $this->deliver($this->subscriptionEvent('evt_past_due', 'subscription.past_due', '2027-02-28T09:00:00Z', 'past_due'));
        $sent = $this->paddle(['data' => ['id' => 'txn_past_due']]);

        $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/payment-method');

        self::assertSame(201, $this->statusCode());
        self::assertSame([['GET /subscriptions/sub_1/update-payment-method-transaction', null]], $sent->value);
    }

    #[Test]
    public function eachNewPieceOfWorkIsRefusedWithBillingReadOnlyAndNothingIsCreated(): void
    {
        $draft = $this->event();
        $copyOf = $this->event();
        $this->readOnly();
        $events = $this->events();
        $readOnly = [403, ErrorCode::BillingReadOnly->type(), 'Ìrè Events is read-only until the payment is made.'];

        self::assertSame($readOnly, $this->refusedOrNot('POST', $this->eventsPath(), $this->newEvent()), 'creating an event');
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/events/' . $copyOf . '/duplicate', ['startsAt' => '2030-12-14T16:00', 'copyGuests' => false]), 'Duplicate');
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $draft]);
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/events/' . $draft . '/make-live'), 'making a draft live');
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/events/' . $draft . '/guests', ['fullName' => 'Bisi Okoro', 'companions' => []]), 'adding a guest to a draft');
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/events/' . $draft . '/guests/from-contacts', ['guests' => [['fullName' => 'Kemi Olatunji']]]), 'importing guests into a draft');
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/events/' . $draft . '/messages', ['audience' => 'all', 'message' => 'Save the date.']), 'a message to a draft\'s guests');
        self::assertSame($readOnly, $this->refusedOrNot('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/members/invite', ['email' => 'kemi@ire.events', 'roleId' => $this->role(SeededRole::Member)->getId()->toRfc4122()]), 'inviting a member');

        self::assertSame($events, $this->events());
        self::assertSame('draft', self::connection()->fetchOne('SELECT status FROM events WHERE id = ?', [$draft]));
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM guests WHERE event_id = ?', [$draft]));
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM invitations'));
    }

    #[Test]
    public function aLiveEventInAReadOnlyOrganisationStillSendsTakesRepliesAndANewGuestChecksInRunsServiceResumesAndExports(): void
    {
        $event = $this->event(live: true);
        $paused = $this->event(live: true);
        $this->as('POST', '/api/events/' . $paused . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $guest = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as('POST', '/api/events/' . $event . '/guests', ['fullName' => 'Bisi Okoro', 'companions' => []])['guest'] ?? null)['id'] ?? null);
        $course = new MenuCourse(self::em()->find(Event::class, Uuid::fromString($event)) ?? self::fail('no event'), 'Starter', null, -1);
        $course->listOwnItems(['Puff puff']);
        self::em()->persist($course);
        self::em()->flush();
        $this->readOnly();

        $this->as('POST', '/api/events/' . $event . '/guests', ['fullName' => 'Tunde Okoro', 'companions' => []]);
        self::assertSame(201, $this->statusCode(), 'a new guest on a live event: ' . Json\encode($this->last()));
        $token = Type\string()->coerce($this->as('GET', '/api/events/' . $event . '/guests/' . $guest . '/link')['url'] ?? null);
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => Str\after($token, '/i/') ?? self::fail('no token'), 'answer' => 'coming']));
        self::assertLessThan(300, $this->statusCode(), 'a reply: ' . Json\encode($this->last()));
        $this->as('POST', '/api/events/' . $paused . '/resume');
        self::assertSame(200, $this->statusCode(), 'a paused event resuming: ' . Json\encode($this->last()));
        $this->as('POST', '/api/events/' . $event . '/guests/export', ['format' => 'csv', 'scope' => 'all', 'people' => []]);
        self::assertSame(200, $this->statusCode(), 'an export: ' . Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable(self::OPEN));

        $this->as('POST', '/api/events/' . $event . '/check-in/walk-ins', ['fullName' => 'Kemi Olatunji']);
        self::assertSame(201, $this->statusCode(), 'a walk-in: ' . Json\encode($this->last()));
        $this->client->setServerParameter('HTTP_X_DEVICE_ID', 'door-phone-0123456789');
        $this->as('POST', '/api/events/' . $event . '/check-in/arrivals', ['guestId' => $guest]);
        self::assertSame(200, $this->statusCode(), 'a check-in: ' . Json\encode($this->last()));
        $this->as('POST', '/api/events/' . $event . '/messages', ['audience' => 'all', 'message' => 'The doors are open.']);
        self::assertSame(202, $this->statusCode(), 'a send: ' . Json\encode($this->last()));
        $this->client->setServerParameter('HTTP_IDEMPOTENCY_KEY', Uuid::v4()->toRfc4122());
        $this->as('POST', '/api/events/' . $event . '/service/start');
        self::assertSame(200, $this->statusCode(), 'service starting: ' . Json\encode($this->last()));
    }

    #[Test]
    public function thirtyDaysReadOnlyEndInFreeThroughTheProviderWithNothingDeletedAndADayLessWaits(): void
    {
        $event = $this->event(live: true);
        $this->readOnly(since: '2027-01-01T09:00:00Z');
        $provider = new ScriptedPaymentProvider(new SubscriptionState(SubscriptionSource::Paddle, 'sub_1', Plan::Enterprise, SubscriptionStatus::Cancelled, null));

        self::mockTime(new DateTimeImmutable('2027-01-31T08:59:00Z'));
        self::assertSame('0 moved to Free.', $this->endReadOnly($provider));
        self::assertSame([], $provider->asked);

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        self::assertSame('1 moved to Free.', $this->endReadOnly($provider));

        $subscription = $this->subscription();
        self::assertSame(['cancelNow'], $provider->asked);
        self::assertSame([Plan::Free, SubscriptionStatus::Cancelled], [$subscription->getPlan(), $subscription->getStatus()]);
        self::assertSame('live', self::connection()->fetchOne('SELECT status FROM events WHERE id = ?', [$event]));
        self::assertSame([], $this->notices(), 'the switch to Free emails as sc-581 does, not as a payment');
    }

    #[Test]
    public function theEmailIsTheBannersWordsWithUpdatePaymentMethodOnlyForBillingManageAndThePaidOneHasNone(): void
    {
        $admin = $this->member('admin@ire.events', SeededRole::Admin);
        $pastDue = $this->rendered($this->owner, BillingStatusNotice::payload($this->organisation->getId(), SubscriptionStatus::PastDue, new DateTimeImmutable('2027-03-03T09:00:00Z'), new DateTimeImmutable('2027-03-14T09:00:00Z')));
        $link = 'Update payment method: https://app.soirely.test/app/settings/plan-and-billing?organisation=' . $this->organisation->getId()->toRfc4122() . '#payment-method';

        self::assertSame('Ìrè Events · Your last payment failed', $pastDue->subject);
        self::assertSame("Ìrè Events · Your last payment failed\n\nYour last payment failed. We will try again on Wednesday 3 Mar. After Sunday 14 Mar, Ìrè Events becomes read-only.\n\n" . $link, $pastDue->body);

        $noRetry = $this->rendered($admin, BillingStatusNotice::payload($this->organisation->getId(), SubscriptionStatus::PastDue, null, new DateTimeImmutable('2027-03-14T09:00:00Z')));
        self::assertSame("Ìrè Events · Your last payment failed\n\nYour last payment failed. After Sunday 14 Mar, Ìrè Events becomes read-only.", $noRetry->body, 'no next try, no middle sentence; billing.read alone, no button');

        $readOnly = $this->rendered($this->owner, BillingStatusNotice::payload($this->organisation->getId(), SubscriptionStatus::ReadOnly, null, null));
        self::assertSame("Ìrè Events · Read-only until the payment is made\n\nRead-only until the payment is made. Live events are running normally.\n\n" . $link, $readOnly->body);

        $paid = $this->rendered($this->owner, BillingStatusNotice::payload($this->organisation->getId(), SubscriptionStatus::Active, null, null));
        self::assertSame("Ìrè Events · Paid. Thank you.\n\nPaid. Thank you.", $paid->body);
        self::assertSame([NotificationChannel::Email], self::service(BillingStatusNotice::class)->channels());
    }

    /** @return Ref<list<array{0: string, 1: mixed}>> each call Paddle was sent, with its body */
    private function paddle(mixed ...$answers): Ref
    {
        /** @var Ref<list<array{0: string, 1: mixed}>> $sent */
        $sent = new Ref([]);
        $queue = Vec\values($answers);
        $http = new MockHttpClient(static function (string $method, string $url, array $options) use ($sent, &$queue): MockResponse {
            $body = Type\optional(Type\string())->coerce($options['body'] ?? '');
            $sent->value[] = [$method . ' ' . Str\strip_prefix($url, 'https://paddle.test'), '' === $body ? null : Json\decode($body)];

            return new MockResponse(Json\encode(\array_shift($queue) ?? self::fail('Paddle was asked once more than expected.')));
        });
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));

        return $sent;
    }

    private function readOnly(string $since = '2027-01-31T09:00:00Z'): void
    {
        self::connection()->executeStatement(
            "UPDATE subscriptions SET plan = 'enterprise', status = 'read_only', source = 'paddle', external_ref = 'sub_1', past_due_since = :since, read_only_since = :since WHERE organisation_id = :organisation",
            ['since' => new DateTimeImmutable($since)->format('Y-m-d H:i:s'), 'organisation' => $this->organisation->getId()->toRfc4122()],
        );
        self::em()->clear();
    }

    private function endReadOnly(PaymentProviderInterface $provider): string
    {
        $output = new BufferedOutput();
        $command = new EndReadOnlyCommand(
            self::service(SubscriptionRepository::class),
            self::service(ContractRepository::class),
            $provider,
            self::service(ProviderStates::class),
            self::service(StatusChangeEffects::class),
            self::em(),
            self::service(ManagerRegistry::class),
            self::service(ClockInterface::class),
            new RecordingLogger(),
        );

        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), $output)));
        self::em()->clear();

        return Str\trim($output->fetch());
    }

    /** @param array<string, mixed> $payload */
    private function rendered(User $to, array $payload): RenderedNotification
    {
        return self::service(BillingStatusNotice::class)->render(NotificationChannel::Email, new Recipient(NotificationAudienceKind::Member, $to->getId(), $to->getName(), 'en', $to->getPrimaryEmailAddress()?->getAddress()), [$payload]);
    }

    /** @return list<array{0: string, 1: ?string, 2: ?string}> each status emailed, with its next try and read-only day */
    private function notices(): array
    {
        return Vec\map(
            Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT payload FROM scheduled_notifications WHERE type = 'billing.status' ORDER BY created_at, id")),
            static function (string $payload): array {
                $notice = Json\typed($payload, Type\shape(['status' => Type\string(), 'retryAt' => Type\nullable(Type\string()), 'readOnlyAt' => Type\nullable(Type\string())], true));

                return [$notice['status'], $notice['retryAt'], $notice['readOnlyAt']];
            },
        );
    }

    /** @return list<string> the provider event each status change was audited with */
    private function audited(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn("SELECT actor_label FROM audit_entries WHERE action = 'organisation.subscription_status_changed' ORDER BY occurred_at"));
    }

    /** @return array<string, mixed> */
    private function subscriptionEvent(string $id, string $type, string $occurredAt, string $status): array
    {
        return [
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => $occurredAt,
            'notification_id' => 'ntf_' . $id,
            'data' => [
                'id' => 'sub_1',
                'status' => $status,
                'customer_id' => 'ctm_1',
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise'],
                'current_billing_period' => ['starts_at' => '2027-01-31T09:00:00Z', 'ends_at' => '2027-02-28T09:00:00Z'],
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function transactionEvent(string $id, string $occurredAt, string $origin): array
    {
        return [
            'event_id' => $id,
            'event_type' => 'transaction.completed',
            'occurred_at' => $occurredAt,
            'notification_id' => 'ntf_' . $id,
            'data' => [
                'id' => 'txn_' . $id,
                'status' => 'completed',
                'origin' => $origin,
                'subscription_id' => 'sub_1',
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise'],
                'payments' => [],
            ],
        ];
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event): void
    {
        $body = Json\encode($event);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function event(bool $live = false): string
    {
        $body = $this->as('POST', $this->eventsPath(), $this->newEvent());
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];

        if ($live) {
            self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
            $this->as('POST', '/api/events/' . $id . '/make-live');
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        return $id;
    }

    /** @return array<string, string> */
    private function newEvent(): array
    {
        return ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN'];
    }

    private function eventsPath(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events';
    }

    private function events(): int
    {
        return self::em()->getRepository(Event::class)->count(['organisation' => $this->organisation->getId()]);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array{0: int, 1: ?string, 2: ?string}|array{} the status, problem type and detail of a refusal, or nothing when it went through
     */
    private function refusedOrNot(string $method, string $path, ?array $body = null): array
    {
        $answer = $this->as($method, $path, $body);

        if ($this->statusCode() < 400) {
            return [];
        }

        return [$this->statusCode(), Type\nullable(Type\string())->coerce($answer['type'] ?? null), Type\nullable(Type\string())->coerce($answer['detail'] ?? null)];
    }

    private function role(SeededRole $as): Role
    {
        return Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
    }

    private function member(string $address, SeededRole $as): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Kemi Olatunji', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        self::service(MembershipMachine::class)->join($this->organisation(), $user, $this->role($as), MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    private function organisation(): Organisation
    {
        return self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
    }

    private function subscription(): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $response = $this->client->getResponse();
        $raw = (string) $response->getContent();

        return '' === $raw || !Str\contains((string) $response->headers->get('Content-Type'), 'json') ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    private static function connection(): Connection
    {
        return self::em()->getConnection();
    }
}
