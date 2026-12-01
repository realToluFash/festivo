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
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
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
use Psl\Json;
use Psl\Type;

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
            ['plan' => 'free', 'status' => 'active', 'contract' => false, 'interval' => null, 'price' => null, 'periodEnd' => null],
            $this->read('plan'),
        );

        $usage = $this->read('usage');
        self::assertSame('Europe/London', $usage['timeZone']);
        self::assertSame(['used' => 0, 'allowed' => 2], $usage['liveEvents']);
        self::assertSame(['used' => 1, 'allowed' => 3], $usage['teamSeats']);
        self::assertSame(['largest' => null, 'allowed' => 100, 'plan' => true], $usage['peoplePerEvent']);
        self::assertSame(['used' => 0, 'included' => 5, 'fromCredits' => 0], $usage['assistantDrafts']);
        self::assertSame(['used' => 0, 'included' => 2_000_000_000, 'fromCredits' => 0], $usage['storageBytes']);
        self::assertSame(['used' => 0, 'included' => 0, 'fromCredits' => 0], $usage['sms']);

        self::assertSame(['balance' => 0, 'includedEachPeriod' => 50, 'rise' => null], $this->read('credits'));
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
            ['plan' => 'enterprise', 'status' => 'past_due', 'contract' => false, 'interval' => 'month', 'price' => ['amount' => $price->monthly, 'currency' => 'GBP'], 'periodEnd' => '2027-01-02T09:00:00+00:00'],
            $this->read('plan'),
        );
        self::assertSame(['largest' => null, 'allowed' => 10_000, 'plan' => false], $this->read('usage')['peoplePerEvent']);
        self::assertSame(['used' => 0, 'allowed' => null], $this->read('usage')['liveEvents']);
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
