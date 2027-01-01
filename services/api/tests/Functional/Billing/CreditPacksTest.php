<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Deletion\Pruner;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\CreditPackPurchase;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception as DBALException;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Ref;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** Credit packs and the credits ledger (sc-3932). */
final class CreditPacksTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->client->disableReboot();
    }

    #[Test]
    public function theCreditsCardOffersTheCataloguePacksInTheAccountsCurrency(): void
    {
        $this->signIn($this->owner);
        $this->client->request('GET', $this->billing() . '/credits');

        self::assertResponseIsSuccessful();
        $card = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['balance' => Type\int(), 'currency' => Type\string(), 'packs' => Type\mixed()], true));
        self::assertSame(
            [0, 'GBP', [['credits' => 1000, 'price' => 900], ['credits' => 5000, 'price' => 4000], ['credits' => 20000, 'price' => 14500]]],
            [$card['balance'], $card['currency'], $card['packs']],
        );
    }

    #[Test]
    public function onlyBillingManageOpensAPacksCheckoutAndItsPriceIsTheCataloguesNeverTheBrowsers(): void
    {
        /** @var Ref<list<array{0: string, 1: mixed}>> $sent */
        $sent = new Ref([]);
        self::getContainer()->set(PaddleApi::class, $this->paddleAnswering(
            $sent,
            ['data' => []],
            ['data' => ['id' => 'ctm_new']],
            ['data' => [['id' => 'add_gb', 'country_code' => 'GB']]],
            ['data' => ['id' => 'txn_pack']],
        ));
        $admin = $this->member('admin@ire.events', SeededRole::Admin);

        $this->signIn($admin);
        $this->client->jsonRequest('POST', $this->billing() . '/credit-packs', ['credits' => 5000]);
        self::assertResponseStatusCodeSame(403);
        self::assertSame([], $sent->value);

        $this->signIn($this->owner);
        $this->client->jsonRequest('POST', $this->billing() . '/credit-packs', ['credits' => 5000, 'price' => 1, 'currency' => 'USD']);
        self::assertResponseStatusCodeSame(201);
        self::assertSame('txn_pack', Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['checkout' => Type\shape(['transactionId' => Type\string()])]))['checkout']['transactionId']);
        self::assertSame([
            'customer_id' => 'ctm_new',
            'address_id' => 'add_gb',
            'currency_code' => 'GBP',
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'credits' => 5000],
            'items' => [[
                'quantity' => 1,
                'price' => [
                    'description' => 'credits 5000',
                    'unit_price' => ['amount' => '4000', 'currency_code' => 'GBP'],
                    'custom_data' => ['credits' => 5000],
                    'product' => ['name' => 'Soirely credits', 'tax_category' => 'standard'],
                ],
            ]],
        ], Vec\values(Vec\filter($sent->value, static fn (array $call): bool => 'POST /transactions' === $call[0]))[0][1] ?? null);

        self::assertSame(['waiting', 0], [$this->purchase('txn_pack'), $this->balance()]);

        $this->client->jsonRequest('POST', $this->billing() . '/credit-packs', ['credits' => 4999]);
        self::assertResponseStatusCodeSame(409);
    }

    #[Test]
    public function aPaidPackAddsItsCreditsOnceAsOneBoughtLineHoweverOftenThePaymentIsReported(): void
    {
        $this->opened('txn_pack', 1000);

        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));
        $this->deliver($this->packEvent('evt_completed', 'transaction.completed', 'txn_pack', 1000));
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));

        self::assertSame(1000, $this->balance());
        self::assertSame([['bought', 1000]], $this->ledger());
        self::assertSame('bought', $this->purchase('txn_pack'));
    }

    #[Test]
    public function thePaidCountIsThePurchasesAndATransactionSoirelyNeverOpenedAddsNothing(): void
    {
        $this->opened('txn_pack', 1000);

        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 20000));
        $this->deliver($this->packEvent('evt_stranger', 'transaction.paid', 'txn_stranger', 5000));

        self::assertSame([1000, [['bought', 1000]]], [$this->balance(), $this->ledger()]);
    }

    #[Test]
    public function aFailedPaymentAddsNothingAndSaysSoInTheBuyersTab(): void
    {
        $this->opened('txn_pack', 1000);

        $this->deliver($this->packEvent('evt_failed', 'transaction.payment_failed', 'txn_pack', 1000));

        self::assertSame(['failed', 0, []], [$this->purchase('txn_pack'), $this->balance(), $this->ledger()]);
    }

    #[Test]
    public function aLedgerLineIsNeverEditedOrDeleted(): void
    {
        $this->opened('txn_pack', 1000);
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));

        foreach (['UPDATE credit_ledger_entries SET credits = 1', 'DELETE FROM credit_ledger_entries'] as $edit) {
            self::connection()->createSavepoint('edit');

            try {
                self::connection()->executeStatement($edit);
                self::fail($edit . ' was allowed.');
            } catch (DBALException $refused) {
                self::assertStringContainsString('never edited or deleted', $refused->getMessage());
            }

            self::connection()->rollbackSavepoint('edit');
        }
    }

    #[Test]
    public function includedCreditsArriveEachMonthAreSpentBeforeBoughtOnesAndWhatIsLeftLapses(): void
    {
        $included = self::service(IncludedCredits::class);
        $included->bringUpToDate();
        $included->bringUpToDate();
        self::assertSame([['included', 50]], $this->ledger());

        $this->opened('txn_pack', 1000);
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));
        $this->use(30);
        self::assertSame(1020, $this->balance());

        self::mockTime(new DateTimeImmutable('2027-02-28T09:00:01Z'));
        $included->bringUpToDate();

        self::assertSame([['included', 50], ['bought', 1000], ['used', -30], ['lapsed', -20], ['included', 50]], $this->ledger());
        self::assertSame(1050, $this->balance());
    }

    #[Test]
    public function creditsPoolAcrossTheOrganisationsOneAccountPaysFor(): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $account = $this->subscription($this->organisation)->getBillingAccount()->getId()->toRfc4122();
        self::connection()->executeStatement('UPDATE subscriptions SET billing_account_id = :account WHERE organisation_id = :organisation', ['account' => $account, 'organisation' => $second->getId()->toRfc4122()]);
        self::em()->clear();

        $included = self::service(IncludedCredits::class);
        $included->bringUpToDate();
        $this->opened('txn_pack', 1000);
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));
        $this->use(70, $second);

        self::assertSame([['included', 50], ['included', 50], ['bought', 1000], ['used', -70]], $this->ledger());
        self::assertSame(1030, $this->balance());
        self::assertSame(70, Type\int()->coerce(self::connection()->fetchOne('SELECT SUM(used) FROM included_credit_grants')));
    }

    #[Test]
    public function aPurgedOrganisationTakesItsAccountWithItsLedgerGrantsAndPurchases(): void
    {
        self::service(IncludedCredits::class)->bringUpToDate();
        $this->opened('txn_pack', 1000);
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));
        self::assertSame([['included', 50], ['bought', 1000]], $this->ledger());

        self::connection()->executeStatement("UPDATE organisations SET deleted_at = '2026-01-01 00:00:00' WHERE id = :organisation", ['organisation' => $this->organisation->getId()->toRfc4122()]);
        self::assertSame(1, self::service(Pruner::class)->prune());

        self::assertSame(
            [0, 0, 0, 0],
            Vec\map(
                ['billing_accounts', 'credit_ledger_entries', 'included_credit_grants', 'credit_pack_purchases'],
                static fn (string $table): int => Type\int()->coerce(self::connection()->fetchOne(Str\format('SELECT COUNT(*) FROM %s', $table))),
            ),
        );
    }

    #[Test]
    public function anOrganisationPurgedFromAPooledAccountLeavesTheAccountsLedgerAsItWas(): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $account = $this->subscription($this->organisation)->getBillingAccount()->getId()->toRfc4122();
        self::connection()->executeStatement('UPDATE subscriptions SET billing_account_id = :account WHERE organisation_id = :organisation', ['account' => $account, 'organisation' => $second->getId()->toRfc4122()]);
        self::em()->clear();
        $this->opened('txn_pack', 1000);
        $this->deliver($this->packEvent('evt_paid', 'transaction.paid', 'txn_pack', 1000));

        self::connection()->executeStatement("UPDATE organisations SET deleted_at = '2026-01-01 00:00:00' WHERE id = :organisation", ['organisation' => $this->organisation->getId()->toRfc4122()]);
        self::service(Pruner::class)->prune();

        self::assertSame([['bought', 1000]], $this->ledger());
        self::assertSame(1000, Type\int()->coerce(self::connection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = :account', ['account' => $account])));
    }

    private function use(int $credits, ?Organisation $by = null): void
    {
        $by ??= $this->organisation;
        $account = $this->subscription($by)->getBillingAccount()->getId();
        self::connection()->transactional(static fn () => self::service(CreditLedger::class)->used($account, $by->getId(), $credits, 'usage/test-' . $credits));
    }

    private function opened(string $transactionId, int $credits): void
    {
        $subscription = $this->subscription($this->organisation);
        self::em()->persist(new CreditPackPurchase($transactionId, $subscription->getBillingAccount(), $subscription->getOrganisation(), self::em()->getReference(User::class, $this->owner->getId()), $credits, Clock\now()));
        self::em()->flush();
    }

    private function purchase(string $transactionId): string
    {
        $this->signIn($this->owner);
        $this->client->request('GET', $this->billing() . '/credit-packs/' . $transactionId);
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['status' => Type\string()], true))['status'];
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne(
            'SELECT credit_balance FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = :organisation)',
            ['organisation' => $this->organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::connection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries ORDER BY occurred_at, id'));
    }

    /** @return array<string, mixed> */
    private function packEvent(string $id, string $type, string $transactionId, int $credits): array
    {
        return [
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => Clock\now()->format(\DATE_ATOM),
            'data' => [
                'id' => $transactionId,
                'status' => Str\strip_prefix($type, 'transaction.'),
                'customer_id' => 'ctm_1',
                'subscription_id' => null,
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'credits' => $credits],
                'items' => [['price' => ['description' => 'credits ' . $credits, 'custom_data' => ['credits' => $credits]], 'quantity' => 1]],
            ],
        ];
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event): void
    {
        $body = Json\encode($event);
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => $this->signature($body, Clock\now()->getTimestamp())], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function signature(string $body, int $at, #[SensitiveParameter] string $secret = self::SECRET): string
    {
        return 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, $secret);
    }

    /**
     * @param Ref<list<array{0: string, 1: mixed}>> $sent
     * @param array<string, mixed>                  ...$answers
     */
    private function paddleAnswering(Ref $sent, array ...$answers): PaddleApi
    {
        return new PaddleApi(
            new MockHttpClient(static function (string $method, string $url, array $options) use (&$answers, $sent): MockResponse {
                $body = $options['body'] ?? '';
                $sent->value[] = [$method . ' ' . Str\strip_prefix($url, 'https://paddle.test'), '' === $body ? null : Json\decode(Type\string()->coerce($body))];

                return new MockResponse(Json\encode(\array_shift($answers) ?? self::fail('Paddle was called once too often.')), ['http_code' => 200]);
            }),
            self::em(),
            self::service(PaddleSubscriptions::class),
            self::service(PaddleInvoices::class),
            self::service(ClockInterface::class),
            'https://paddle.test',
            'test-key',
        );
    }

    private function subscription(Organisation $of): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($of->getId());
    }

    private function billing(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing';
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $as): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($this->organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    private static function connection(): Connection
    {
        return self::em()->getConnection();
    }
}
