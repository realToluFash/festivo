<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Invoice;
use App\Entity\NoticeEvidence;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\CataloguePart;
use App\Enum\InvoiceStatus;
use App\Enum\NoticeEvidenceKind as Kind;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-201662: the plan card's immediate cancellation, from the payments and the notice evidence recorded on them. */
final class CancellationRouteTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array UNDATED = ['kind' => 'undated'];
    private const array LONDON = ['kind' => 'dated', 'day' => '2026-12-24', 'zone' => 'Europe/London'];

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2025-12-01T10:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::em()->flush();
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Africa/Lagos');
        self::em()->flush();
    }

    /**
     * @param non-empty-list<array{at: string, interval?: BillingInterval, origin?: ?string, country?: ?string, paidAt?: ?string}> $payments
     * @param list<array{Kind, ?string, int}>                                                                                      $evidence each with its day and the payment it is on
     * @param array<string, ?array<string, string>>                                                                                $expected by the moment it is read
     */
    #[Test]
    #[DataProvider('purchases')]
    public function theRouteFollowsTheQualifyingPaymentAndItsEvidence(array $payments, array $evidence, array $expected): void
    {
        $this->subscribed($payments, $evidence);

        foreach ($expected as $at => $route) {
            self::assertSame($route, $this->routeAt($at), $at);
        }
    }

    /** @return iterable<string, array{non-empty-list<array{at: string, interval?: BillingInterval, origin?: ?string, country?: ?string, paidAt?: ?string}>, list<array{Kind, ?string, int}>, array<string, ?array<string, string>>}> */
    public static function purchases(): iterable
    {
        $year = BillingInterval::Year;
        $renewal = 'subscription_recurring';
        $change = 'subscription_update';
        $december = ['at' => '2026-12-10T23:30:00Z'];
        $yearBefore = ['at' => '2025-12-10T23:30:00Z', 'interval' => $year];
        $renewed = [...$december, 'interval' => $year, 'origin' => $renewal];
        $france = ['at' => '2027-02-28T23:30:00Z', 'country' => 'FR'];
        $onTime = [Kind::OnTime, null, 0];

        yield 'a UK purchase counts in London, not in the organisation\'s zone' => [[$december], [$onTime], ['2026-12-24T23:59:59Z' => self::LONDON, '2026-12-25T00:00:00Z' => null]];
        yield 'elsewhere counts in the organisation\'s zone at the purchase' => [
            [[...$december, 'country' => 'NG']], [$onTime],
            ['2026-12-25T22:59:59Z' => ['kind' => 'dated', 'day' => '2026-12-25', 'zone' => 'Africa/Lagos'], '2026-12-25T23:00:00Z' => null],
        ];
        yield 'a UK yearly renewal opens a window' => [[$yearBefore, $renewed], [[Kind::OnTime, null, 1]], ['2026-12-20T10:00:00Z' => self::LONDON, '2026-12-25T00:00:00Z' => null]];
        yield 'a UK renewal with no notice shown runs 12 months from its fourteenth day' => [[$yearBefore, $renewed], [$onTime], ['2026-12-20T10:00:00Z' => self::UNDATED, '2027-12-23T23:59:59Z' => self::UNDATED, '2027-12-24T00:00:00Z' => null]];
        $toFebruary = ['at' => '2027-02-15T10:00:00Z'];
        $toLeapDay = ['at' => '2028-02-15T10:00:00Z'];
        yield 'UK, no notice shown, fourteenth day on 1 March 2027' => [[$toFebruary], [], ['2027-03-02T10:00:00Z' => self::UNDATED, '2028-02-29T23:59:59Z' => self::UNDATED, '2028-03-01T00:00:00Z' => null]];
        yield 'UK, notice missing, fourteenth day on 29 February 2028' => [[$toLeapDay], [[Kind::Missing, null, 0]], ['2029-02-28T23:59:59Z' => self::UNDATED, '2029-03-01T00:00:00Z' => null]];
        yield 'a UK renewal with its fourteenth day on 1 March 2027' => [
            [['at' => '2026-02-15T10:00:00Z', 'interval' => $year], [...$toFebruary, 'interval' => $year, 'origin' => $renewal]], [$onTime],
            ['2028-02-29T23:59:59Z' => self::UNDATED, '2028-03-01T00:00:00Z' => null],
        ];
        yield 'a UK renewal with its fourteenth day on 29 February 2028' => [
            [['at' => '2027-02-15T10:00:00Z', 'interval' => $year], [...$toLeapDay, 'interval' => $year, 'origin' => $renewal]], [$onTime],
            ['2029-02-28T23:59:59Z' => self::UNDATED, '2029-03-01T00:00:00Z' => null],
        ];
        yield 'UK, a late notice counts its own day as the first' => [[$toFebruary], [[Kind::Late, '2027-05-10', 0]], ['2027-05-23T22:59:59Z' => self::UNDATED, '2027-05-23T23:00:00Z' => null]];
        yield 'UK, a late notice on the day of buying leaves the fourteenth day' => [[$toFebruary], [[Kind::Late, '2027-02-15', 0]], ['2027-03-01T23:59:59Z' => self::UNDATED, '2027-03-02T00:00:00Z' => null]];
        yield 'UK, a later day given extends a missing notice' => [[$toFebruary], [[Kind::LaterGiven, '2028-04-10', 0]], ['2028-04-10T22:59:59Z' => self::UNDATED, '2028-04-10T23:00:00Z' => null]];
        yield 'UK, a later day reported and not verified' => [[$toFebruary], [[Kind::LaterReported, null, 0]], ['2036-01-01T10:00:00Z' => self::UNDATED]];
        yield 'UK, no time of payment' => [[[...$toFebruary, 'paidAt' => null]], [], ['2036-01-01T10:00:00Z' => self::UNDATED]];
        yield 'a late notice on the first UK payment can outlast the renewal\'s day' => [
            [$yearBefore, $renewed], [[Kind::Late, '2026-12-15', 0], [Kind::OnTime, null, 1]],
            ['2026-12-20T10:00:00Z' => self::UNDATED, '2026-12-28T23:59:59Z' => self::UNDATED, '2026-12-29T00:00:00Z' => null],
        ];
        yield 'a monthly renewal opens none' => [[['at' => '2026-11-10T23:30:00Z'], [...$december, 'origin' => $renewal]], [$onTime], ['2026-12-12T10:00:00Z' => null]];
        yield 'a yearly renewal outside the UK opens none' => [[[...$yearBefore, 'country' => 'NG'], [...$renewed, 'country' => 'NG']], [$onTime, [Kind::OnTime, null, 1]], ['2026-12-12T10:00:00Z' => null]];
        yield 'an upgrade opens none' => [[['at' => '2026-11-20T09:00:00Z'], [...$december, 'origin' => $change]], [$onTime], ['2026-12-12T10:00:00Z' => null]];
        $moved = [['at' => '2025-11-10T09:00:00Z'], [...$yearBefore, 'origin' => $change]];
        yield 'a UK move to yearly is not settled' => [$moved, [$onTime, [Kind::OnTime, null, 1]], ['2025-12-20T10:00:00Z' => self::UNDATED, '2036-01-01T10:00:00Z' => self::UNDATED]];
        yield 'a move to yearly in Canada is not settled, renewed or not' => [
            [['at' => '2025-11-10T09:00:00Z', 'country' => 'CA'], [...$yearBefore, 'country' => 'CA', 'origin' => $change], [...$renewed, 'country' => 'CA']],
            [$onTime, [Kind::OnTime, null, 1], [Kind::OnTime, null, 2]], ['2025-12-30T10:00:00Z' => self::UNDATED, '2036-01-01T10:00:00Z' => self::UNDATED],
        ];
        yield 'a UK yearly renewal after a move has its own window' => [
            [...$moved, $renewed], [$onTime, [Kind::OnTime, null, 1], [Kind::OnTime, null, 2]], ['2026-12-20T10:00:00Z' => self::LONDON, '2026-12-25T00:00:00Z' => null],
        ];
        yield 'a UK move whose late notice could outlast the renewal' => [
            [...$moved, $renewed], [$onTime, [Kind::Late, '2026-12-15', 1], [Kind::OnTime, null, 2]],
            ['2026-12-20T10:00:00Z' => self::UNDATED, '2026-12-28T23:59:59Z' => self::UNDATED, '2026-12-29T00:00:00Z' => null],
        ];
        yield 'a later day the buyer was given replaces the fourteenth' => [
            [$december], [$onTime, [Kind::LaterGiven, '2027-01-24', 0]],
            ['2027-01-24T23:59:59Z' => ['kind' => 'dated', 'day' => '2027-01-24', 'zone' => 'Europe/London'], '2027-01-25T00:00:00Z' => null],
        ];
        yield 'on time and reported missing is not on time' => [[$december], [$onTime, [Kind::Missing, null, 0]], ['2027-03-01T10:00:00Z' => self::UNDATED]];

        yield 'France, notice on time' => [[$france], [$onTime], ['2027-03-02T10:00:00Z' => self::UNDATED, '2027-04-12T21:59:59Z' => self::UNDATED, '2027-04-12T22:00:00Z' => null]];
        yield 'France, notice received late' => [[$france], [[Kind::Late, '2027-05-10', 0]], ['2027-06-21T21:59:59Z' => self::UNDATED, '2027-06-21T22:00:00Z' => null]];
        yield 'France, no notice shown' => [[$france], [], ['2028-04-12T21:59:59Z' => self::UNDATED, '2028-04-12T22:00:00Z' => null]];
        yield 'France, late with no day of receipt' => [[$france], [[Kind::LateUnknown, null, 0]], ['2028-04-12T21:59:59Z' => self::UNDATED, '2028-04-12T22:00:00Z' => null]];
        yield 'France, an earlier day given changes nothing' => [[$france], [$onTime, [Kind::LaterGiven, '2027-04-01', 0]], ['2027-04-12T21:59:59Z' => self::UNDATED, '2027-04-12T22:00:00Z' => null]];
        yield 'France, a later day given on a renewal extends it' => [
            [$france, ['at' => '2027-03-31T09:00:00Z', 'country' => 'FR', 'origin' => $renewal]], [$onTime, [Kind::LaterGiven, '2027-05-01', 1]],
            ['2027-05-01T21:59:59Z' => self::UNDATED, '2027-05-01T22:00:00Z' => null],
        ];
        yield 'France, a later day reported and not verified' => [[$france], [$onTime, [Kind::LaterReported, null, 0]], ['2036-01-01T10:00:00Z' => self::UNDATED]];
        yield 'France, a move to yearly counts from the move' => [
            [$france, ['at' => '2027-03-12T23:30:00Z', 'country' => 'FR', 'interval' => $year, 'origin' => $change]], [$onTime, [Kind::OnTime, null, 1]],
            ['2027-04-24T21:59:59Z' => self::UNDATED, '2027-04-24T22:00:00Z' => null],
        ];
        $spain = ['at' => '2027-01-14T23:30:00Z', 'country' => 'ES'];
        yield 'Spain, bought on the 15th in Madrid and the 14th in the Canaries' => [[$spain], [$onTime], ['2027-02-26T22:59:59Z' => self::UNDATED, '2027-02-26T23:00:00Z' => null]];
        yield 'Spain, a later day given ends last in the Canaries' => [[$spain], [$onTime, [Kind::LaterGiven, '2027-03-10', 0]], ['2027-03-10T23:59:59Z' => self::UNDATED, '2027-03-11T00:00:00Z' => null]];
        yield 'Portugal, bought on the 15th in Lisbon and the 14th in the Azores' => [
            [['at' => '2027-01-15T00:30:00Z', 'country' => 'PT']], [$onTime], ['2027-02-26T23:59:59Z' => self::UNDATED, '2027-02-27T00:00:00Z' => null],
        ];
        yield 'France, a yearly renewal restarts nothing' => [
            [[...$yearBefore, 'country' => 'FR'], [...$renewed, 'country' => 'FR']], [$onTime], ['2026-12-12T10:00:00Z' => null],
        ];

        $firstIn = static fn (string $country): array => ['at' => '2026-02-10T10:00:00Z', 'interval' => $year, 'country' => $country];
        $thenUk = ['at' => '2027-02-10T10:00:00Z', 'interval' => $year, 'origin' => $renewal];
        $bothOnTime = [$onTime, [Kind::OnTime, null, 1]];
        $toFebruary24 = ['2027-02-15T10:00:00Z' => ['kind' => 'dated', 'day' => '2027-02-24', 'zone' => 'Europe/London'], '2027-02-24T23:59:59Z' => ['kind' => 'dated', 'day' => '2027-02-24', 'zone' => 'Europe/London'], '2027-02-25T00:00:00Z' => null];
        yield 'France, then a UK yearly renewal with its own window' => [[$firstIn('FR'), $thenUk], $bothOnTime, $toFebruary24];
        yield 'France, then a UK yearly renewal with no notice shown' => [[$firstIn('FR'), $thenUk], [$onTime], ['2027-02-15T10:00:00Z' => self::UNDATED, '2028-02-23T23:59:59Z' => self::UNDATED, '2028-02-24T00:00:00Z' => null]];
        yield 'France with no notice shown outlasts the UK renewal' => [[$firstIn('FR'), $thenUk], [[Kind::OnTime, null, 1]], ['2027-02-15T10:00:00Z' => self::UNDATED, '2027-03-24T22:59:59Z' => self::UNDATED, '2027-03-24T23:00:00Z' => null]];
        yield 'Nigeria, then a UK yearly renewal with its own window' => [[$firstIn('NG'), $thenUk], $bothOnTime, $toFebruary24];
        yield 'Nigeria with no notice shown keeps a UK renewal undated' => [[$firstIn('NG'), $thenUk], [[Kind::OnTime, null, 1]], ['2027-02-15T10:00:00Z' => self::UNDATED, '2036-01-01T10:00:00Z' => self::UNDATED]];
        yield 'the UK, then a yearly renewal in Nigeria opens none' => [[$firstIn('GB'), [...$thenUk, 'country' => 'NG']], $bothOnTime, ['2027-02-15T10:00:00Z' => null]];
        yield 'a yearly renewal with no country kept may be a UK one' => [[$firstIn('FR'), [...$thenUk, 'country' => null]], $bothOnTime, ['2027-02-15T10:00:00Z' => self::UNDATED]];
        yield 'a UK move to yearly after a first purchase in France is not settled' => [
            [['at' => '2027-01-10T10:00:00Z', 'country' => 'FR'], [...$thenUk, 'origin' => $change]], $bothOnTime, ['2036-01-01T10:00:00Z' => self::UNDATED],
        ];
        yield 'the UK, then a move to yearly in France leaves the first its own window' => [
            [['at' => '2027-01-10T10:00:00Z'], [...$thenUk, 'country' => 'FR', 'origin' => $change]], [[Kind::OnTime, null, 1]],
            ['2027-03-25T10:00:00Z' => self::UNDATED, '2028-01-23T23:59:59Z' => self::UNDATED, '2028-01-24T00:00:00Z' => null],
        ];

        $longAfter = ['2036-01-01T10:00:00Z' => self::UNDATED];
        yield 'no country recorded' => [[[...$december, 'country' => null]], [$onTime], $longAfter];
        yield 'no time of payment' => [[[...$france, 'paidAt' => null]], [$onTime], $longAfter];
        yield 'the first payment was never received' => [[[...$december, 'origin' => $renewal]], [$onTime], $longAfter];
        yield 'the reason for the payment was never kept' => [[[...$december, 'origin' => null]], [$onTime], $longAfter];
    }

    #[Test]
    #[DataProvider('awaited')]
    public function aUkYearlyRenewalThatHasNotReachedUsKeepsTheRoute(string $accountIn, string $boughtIn, BillingInterval $interval, mixed $expected): void
    {
        $this->subscribed([['at' => '2026-02-10T10:00:00Z', 'interval' => $interval, 'country' => $boughtIn]], [[Kind::OnTime, null, 0]], unpaidAfter: 0);
        self::em()->getConnection()->executeStatement('UPDATE billing_accounts SET country_code = ?', [$accountIn]);
        self::em()->clear();

        self::assertSame($expected, $this->routeAt('2027-02-15T10:00:00Z'));
    }

    /** @return iterable<string, array{string, string, BillingInterval, ?array<string, string>}> */
    public static function awaited(): iterable
    {
        yield 'a UK yearly plan' => ['GB', 'GB', BillingInterval::Year, self::UNDATED];
        yield 'bought in France by an account now in the UK' => ['GB', 'FR', BillingInterval::Year, self::UNDATED];
        yield 'a yearly plan outside the UK, whose renewal opens nothing' => ['FR', 'FR', BillingInterval::Year, null];
        yield 'a monthly plan, whose renewal opens nothing' => ['GB', 'GB', BillingInterval::Month, null];
    }

    #[Test]
    public function aCorrectionBringsTheRouteBackAndTheKeptWindowNamesItsEvidence(): void
    {
        $this->subscribed([['at' => '2027-02-28T23:30:00Z', 'country' => 'FR']], [[Kind::OnTime, null, 0]]);
        $entry = $this->notice()->getId()->toRfc4122();

        self::assertSame(self::UNDATED, $this->routeAt('2027-04-12T21:59:59Z'));
        self::assertNull($this->notice()->getInvoice()->getCancellationWindow());
        self::assertNull($this->routeAt('2027-04-13T10:00:00Z'));
        self::assertSame([
            'transaction' => 'txn_0',
            'purchasedAt' => '2027-02-28T23:30:00+00:00',
            'countriesChecked' => ['FR' => [
                'zone' => 'Europe/Paris',
                'evidenceCase' => 'timely',
                'noticeSource' => 'notice_evidence:' . $entry,
                'baseDay' => '2027-03-15',
                'marginDays' => 28,
                'day' => '2027-04-12',
            ]],
            'governedBy' => 'local',
            'day' => '2027-04-12',
            'endedAt' => '2027-04-13T00:00:00+02:00',
        ], $this->notice()->getInvoice()->getCancellationWindow());

        $notice = $this->notice();
        self::em()->persist(new NoticeEvidence($notice->getOrganisation(), $notice->getInvoice(), Kind::NotProven, null, 'Ticket 9', new DateTimeImmutable('2027-04-14'), new DateTimeImmutable('2027-04-14T09:00:00Z'), 'Ana', $notice, 'Another buyer\'s notice'));
        self::em()->flush();

        self::assertSame(self::UNDATED, $this->routeAt('2027-04-14T10:00:00Z'));
        self::assertNull($this->routeAt('2028-04-13T10:00:00Z'));
        self::assertSame('2028-04-12', $this->notice()->getInvoice()->getCancellationWindow()['day'] ?? null);
    }

    /**
     * @param non-empty-list<array{at: string, interval?: BillingInterval, origin?: ?string, country?: ?string, paidAt?: ?string}> $payments
     * @param list<array{Kind, ?string, int}>                                                                                      $evidence
     */
    private function subscribed(array $payments, array $evidence, ?int $unpaidAfter = null): void
    {
        $periodEnd = new DateTimeImmutable('2037-01-01T09:00:00Z');
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-16 solo and agency') ?? self::fail('The Solo and Agency catalogue is missing.');
        $interval = Iter\last($payments)['interval'] ?? BillingInterval::Month;
        self::service(SubscriptionChanger::class)->apply(
            $subscription,
            new SubscriptionState(SubscriptionSource::Paddle, 'sub_paid', Plan::Solo, SubscriptionStatus::Active, $periodEnd, interval: $interval),
            ChangedBy::provider('evt_paid', new DateTimeImmutable('2025-12-01T10:00:00Z')),
            purchase: self::service(Catalogue::class)->plansVersion($version->getId()),
        );
        $invoices = [];

        foreach ($payments as $index => $payment) {
            $at = new DateTimeImmutable($payment['at']);
            $paidAt = Iter\contains_key($payment, 'paidAt') ? $payment['paidAt'] : $payment['at'];
            $invoice = new Invoice($subscription->getBillingAccount(), 'txn_' . $index, 'SOI-' . $index, $at, 3000, 'GBP', InvoiceStatus::Paid, $at);
            $invoice->forOrganisation($this->organisation);
            $invoice->paysFor('sub_paid', $at, $index === $unpaidAfter ? $at->modify('+1 year') : $periodEnd);
            $invoice->setWhatFor(false, Plan::Solo, $payment['interval'] ?? BillingInterval::Month, null, null);
            $invoice->setPaidAt(null === $paidAt ? null : new DateTimeImmutable($paidAt));
            $invoice->setOrigin(Iter\contains_key($payment, 'origin') ? $payment['origin'] : 'web');
            $invoice->setPurchasedIn(Iter\contains_key($payment, 'country') ? $payment['country'] : 'GB', 'Africa/Lagos');
            self::em()->persist($invoice);
            $invoices[] = $invoice;
        }

        foreach ($evidence as [$kind, $day, $on]) {
            self::em()->persist(new NoticeEvidence($this->organisation, $invoices[$on], $kind, null === $day ? null : new DateTimeImmutable($day), 'Ticket 1', new DateTimeImmutable('2027-01-01'), new DateTimeImmutable('2027-01-01T09:00:00Z'), 'Ana'));
        }

        self::em()->flush();
    }

    private function notice(): NoticeEvidence
    {
        self::em()->clear();

        return self::em()->getRepository(NoticeEvidence::class)->findOneBy(['kind' => Kind::OnTime]) ?? self::fail('The notice was not kept.');
    }

    private function routeAt(string $at): mixed
    {
        self::mockTime(new DateTimeImmutable($at));
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->owner));
        $this->client->request('GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/plan');
        self::assertResponseIsSuccessful((string) $this->client->getResponse()->getContent());

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['immediateCancellation' => Type\mixed()], true))['immediateCancellation'];
    }
}
