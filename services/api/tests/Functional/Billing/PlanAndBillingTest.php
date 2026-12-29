<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\CatalogueVersion;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** sc-3934: Plan and billing reads each card on its own, for billing.read only. */
final class PlanAndBillingTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
    }

    #[Test]
    public function freeReadsNoPriceItsAllowancesAndNoLargestEvent(): void
    {
        $this->signIn($this->owner);

        self::assertSame(
            ['plan' => 'free', 'status' => 'active', 'invoiced' => false, 'interval' => null, 'price' => null, 'periodEnd' => null, 'timeZone' => 'Europe/London', 'onContract' => false, 'trial' => false, 'awaitsTerm' => false, 'selfServe' => false, 'immediateCancellation' => null, 'sold' => true, 'movedFromAgency' => false, 'scheduled' => null],
            $this->read('plan'),
        );

        $usage = $this->read('usage');
        self::assertSame('Europe/London', $usage['timeZone']);
        self::assertSame(['used' => 0, 'allowed' => 2], $usage['liveEvents']);
        self::assertSame(['used' => 1, 'allowed' => 3], $usage['teamSeats']);
        self::assertSame(['largest' => null, 'allowed' => 100, 'plan' => true], $usage['peoplePerEvent']);
        self::assertSame(['used' => 0, 'included' => 5, 'fromCredits' => 0], $usage['assistantDrafts']);
        self::assertSame(['used' => 0, 'included' => 2_000_000_000, 'fromCredits' => 0], $usage['storageBytes']);
        self::assertSame(['used' => 0, 'included' => 0, 'sent' => 0], Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce($usage['sms']), ['used', 'included', 'sent']));

        self::assertSame([
            'balance' => 0,
            'currency' => 'GBP',
            'organisations' => 1,
            'packs' => [['credits' => 1000, 'price' => 900], ['credits' => 5000, 'price' => 4000], ['credits' => 20000, 'price' => 14500]],
            'includedEachPeriod' => 50,
            'rise' => null,
            'whatsAppRise' => null,
            'timeZone' => 'Europe/London',
            'lines' => [],
            'more' => false,
        ], $this->read('credits'));
    }

    #[Test]
    public function aMonthlyPlanReadsItsMonthlyPriceInTheAccountsCurrencyAndNoCeilingButTheEventCapacity(): void
    {
        $subscription = $this->subscription();
        self::service(SubscriptionChanger::class)->apply(
            $subscription,
            new SubscriptionState(SubscriptionSource::Paddle, 'sub_1', Plan::Enterprise, SubscriptionStatus::PastDue, new DateTimeImmutable('2027-01-02T09:00:00Z'), interval: BillingInterval::Month),
            ChangedBy::provider('evt_1', new DateTimeImmutable('2026-12-02T09:00:00Z')),
        );
        $price = self::service(Catalogue::class)->soldTo($subscription)->plan(Plan::Enterprise)->price('GBP') ?? self::fail('Enterprise has no GBP price.');
        $this->signIn($this->owner);

        self::assertSame(
            ['plan' => 'enterprise', 'status' => 'past_due', 'invoiced' => false, 'interval' => 'month', 'price' => ['amount' => $price->monthly, 'currency' => 'GBP'], 'periodEnd' => '2027-01-02T09:00:00+00:00', 'timeZone' => 'Europe/London', 'onContract' => false, 'trial' => false, 'awaitsTerm' => false, 'selfServe' => false, 'immediateCancellation' => null, 'sold' => true, 'movedFromAgency' => false, 'scheduled' => null],
            $this->read('plan'),
        );
        self::assertSame(['largest' => null, 'allowed' => 10_000, 'plan' => false], $this->read('usage')['peoplePerEvent']);
        self::assertSame(['used' => 0, 'allowed' => null], $this->read('usage')['liveEvents']);
    }

    #[Test]
    #[TestWith([Plan::Solo, BillingInterval::Month, null])]
    #[TestWith([Plan::Solo, BillingInterval::Year, null])]
    #[TestWith([Plan::Agency, BillingInterval::Month, null])]
    #[TestWith([Plan::Agency, BillingInterval::Year, null])]
    #[TestWith([Plan::Solo, BillingInterval::Month, Plan::Free])]
    #[TestWith([Plan::Agency, BillingInterval::Year, Plan::Solo])]
    public function onlyTheBillingManagerReadsTheUndatedRouteWhenPurchaseEvidenceIsMissing(Plan $plan, BillingInterval $interval, ?Plan $scheduled): void
    {
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-16 solo and agency')
            ?? self::fail('The Solo and Agency catalogue is missing.');
        $periodEnd = new DateTimeImmutable(BillingInterval::Year === $interval ? '2027-12-17T09:00:00Z' : '2027-01-17T09:00:00Z');
        self::service(SubscriptionChanger::class)->apply(
            $this->subscription(),
            new SubscriptionState(
                SubscriptionSource::Paddle,
                'sub_paid',
                $plan,
                SubscriptionStatus::Active,
                $periodEnd,
                interval: $interval,
                scheduledPlan: $scheduled,
                scheduledAt: null === $scheduled ? null : $periodEnd,
            ),
            ChangedBy::provider('evt_paid', new DateTimeImmutable('2026-12-17T09:00:00Z')),
            purchase: self::service(Catalogue::class)->plansVersion($version->getId()),
        );
        $admin = $this->member('admin@ire.events', SeededRole::Admin);
        $this->signIn($this->owner);
        $card = $this->read('plan');
        self::assertSame($plan->value, $card['plan']);
        self::assertSame($interval->value, $card['interval']);
        self::assertSame(null === $scheduled ? null : ['plan' => $scheduled->value, 'at' => $periodEnd->format(\DATE_ATOM)], $card['scheduled']);
        self::assertSame(['kind' => 'undated'], $card['immediateCancellation']);

        $this->signIn($admin);
        self::assertNull($this->read('plan')['immediateCancellation']);
    }

    #[Test]
    public function theLargestEventCountsEveryGuestAndCompanionOfAnUnfinishedOneDraftsIncluded(): void
    {
        $now = new DateTimeImmutable();
        $draft = $this->event('Board dinner', $now->modify('+30 days'));
        $host = $this->guest($draft, 'Ada Obi');
        self::em()->persist(Guest::companionOf($host, null, null, 1, null));
        $this->guest($draft, 'Bisi Ade');

        $live = $this->event('Launch party', $now->modify('+10 days'));
        $live->makeLive($now);
        $this->guest($live, 'Chidi Eze');
        $this->guest($live, 'Dayo Ola');
        $this->guest($live, 'Efe Ike')->remove($now, null);
        $this->guest($live, 'Femi Uba')->remove($now, null);

        $ended = $this->event('Gala', $now->modify('+5 days'));
        foreach (['Gbenga', 'Hauwa', 'Ife', 'Jide', 'Kemi', 'Lola'] as $name) {
            $this->guest($ended, $name);
        }
        $ended->end($now->modify('-1 hour'));
        self::em()->flush();
        $this->signIn($this->owner);

        $people = Type\shape(['largest' => Type\mixed()], true)->coerce($this->read('usage')['peoplePerEvent']);
        self::assertSame(['name' => 'Board dinner', 'people' => 3], $people['largest'], 'the draft, its companion counted, over a live event counting its removed guests and an ended one');
    }

    #[Test]
    public function anAnnouncedRiseListsEachUnitThatRisesWithItsDate(): void
    {
        $repository = self::service(CatalogueVersionRepository::class);
        $terms = ($repository->findOneByName(CataloguePart::UnitCosts, '2026-10-19') ?? self::fail('missing'))->getTerms();
        $sms = Type\dict(Type\string(), Type\mixed())->coerce($terms['sms_per_segment'] ?? []);
        $from = Type\int()->coerce($sms['GB'] ?? 0);
        $terms['sms_per_segment'] = [...$sms, 'GB' => $from + 1];
        $rise = self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2026-12-01', $terms, 'Twilio repriced', 'Ada at Soirely');
        $this->signIn($this->owner);

        self::assertSame(
            ['effectiveFrom' => $rise->getEffectiveFrom()->format(\DATE_ATOM), 'units' => [['unit' => 'sms', 'country' => 'GB', 'category' => null, 'from' => $from, 'to' => $from + 1]]],
            $this->read('credits')['rise'],
        );
    }

    #[Test]
    public function anAnnouncedRiseInAFloorPlanIsNamedAsOne(): void
    {
        $costs = self::service(Catalogue::class)->unitCosts();
        $terms = (self::em()->find(CatalogueVersion::class, $costs->versionId) ?? self::fail('missing'))->getTerms();
        $terms['ai'] = [...Type\dict(Type\string(), Type\mixed())->coerce($terms['ai'] ?? []), 'floor_plan' => 44];
        self::service(CatalogueKeeper::class)->publish(CataloguePart::UnitCosts, '2026-12-01', $terms, 'Longer plans', 'Ada at Soirely');
        $this->signIn($this->owner);

        self::assertSame(
            [['unit' => 'assistant_floor_plan', 'country' => null, 'category' => null, 'from' => 40, 'to' => 44]],
            Type\shape(['units' => Type\mixed()], true)->coerce($this->read('credits')['rise'])['units'],
        );
    }

    #[Test]
    public function anAdminReadsEveryCardAndAMemberIsRefusedEach(): void
    {
        $admin = $this->member('admin@ire.events', SeededRole::Admin);
        $member = $this->member('member@ire.events', SeededRole::Member);

        foreach (['plan', 'usage', 'credits'] as $card) {
            $this->signIn($admin);
            $this->client->request('GET', $this->path($card));
            self::assertResponseIsSuccessful($card);

            $this->signIn($member);
            $this->client->request('GET', $this->path($card));
            self::assertResponseStatusCodeSame(403, $card);
            self::assertSame(ErrorCode::PermissionRequired->type(), Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['type' => Type\string()], true))['type']);
        }
    }

    /** @return array<string, mixed> */
    private function read(string $card): array
    {
        $this->client->request('GET', $this->path($card));
        self::assertResponseIsSuccessful($card);

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $card): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/' . $card;
    }

    private function subscription(): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private function event(string $name, DateTimeImmutable $startsAt): Event
    {
        $event = new Event($this->organisation, $name, EventType::Wedding, $startsAt, $startsAt->modify('+6 hours'), 'GBP');
        self::em()->persist($event);

        return $event;
    }

    private function guest(Event $event, string $name): Guest
    {
        $guest = Guest::listed($event, $name, Str\lowercase($name), null, null, null, Uuid::v4()->toRfc4122(), Uuid::v4()->toRfc4122());
        self::em()->persist($guest);

        return $guest;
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
}
