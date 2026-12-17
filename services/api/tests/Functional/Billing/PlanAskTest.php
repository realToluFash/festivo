<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\CatalogueVersion;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\SupportOverride;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\CataloguePart;
use App\Enum\EventType;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\InvitesPeople;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;

/** sc-100169: somebody refused by a plan limit has each owner emailed the link to Compare plans. */
final class PlanAskTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use InvitesPeople;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string RAISE_ENDS_AT = '2026-12-19T00:00:00Z';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime('2026-12-14T12:00:00Z');
        self::getContainer()->set('cache.entitlements', new ArrayAdapter(clock: new Clock()));

        $this->owner = $this->account('folake@ire.events', 'Folake Ade');
        self::onboard($this->owner, withOrganisation: false);
        $this->owner->setLocale('en');
        $this->owner->setTimezone('Europe/London');
        $this->organisation = self::service(OrganisationFounder::class)
            ->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
    }

    #[Test]
    #[TestWith(['enquiries'])]
    #[TestWith(['margin'])]
    public function aFeatureAskEmailsTheLowestPlanToTheOwner(string $feature): void
    {
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-16 solo and agency');
        self::assertNotNull($version);
        self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->setCatalogueVersion($version);
        self::em()->flush();
        self::service(Catalogue::class)->forget();
        self::service(Entitlements::class)->forget($this->organisation->getId());
        $member = $this->member(
            'kemi@ire.events',
            'Kemi Alade',
            'margin' === $feature ? SeededRole::Admin : SeededRole::Member,
        );
        $organisationId = $this->organisation->getId()->toRfc4122();
        $path = 'margin' === $feature
            ? '/api/events/' . $this->event('Summer gala') . '/budget/margin/plan-asks'
            : '/api/orgs/' . $organisationId . '/enquiries/plan-asks';
        $this->client->setServerParameter(
            'HTTP_AUTHORIZATION',
            'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($member),
        );

        $this->client->jsonRequest('POST', $path, []);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        $email = $this->emails()['folake@ire.events']['body'] ?? '';
        self::assertStringContainsString(
            'margin' === $feature ? 'Margin is available on Solo' : 'Enquiries are available on Solo',
            $email,
        );
        self::assertStringContainsString('plans=compare&limit=solo', $email);
    }

    #[Test]
    public function aMarginAskRequiresTheEventsMarginPermission(): void
    {
        $member = $this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member);
        $event = $this->event('Summer gala');
        $this->client->setServerParameter(
            'HTTP_AUTHORIZATION',
            'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($member),
        );

        $this->client->jsonRequest('POST', '/api/events/' . $event . '/budget/margin/plan-asks', []);

        self::assertSame(404, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function eachOwnerIsSentOneEmailInTheirOwnLanguageAndAnAdminIsSentNone(): void
    {
        $second = $this->member('amelie@ire.events', 'Amelie Roux', SeededRole::Owner);
        $second->setLocale('fr');
        $this->member('ines@ire.events', 'Inés García', SeededRole::Owner)->setLocale('es');
        $this->member('admin@ire.events', 'Tunde Bello', SeededRole::Admin);
        self::em()->flush();

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member), 'team_seats');

        self::assertSame([200, ['owners' => 3]], $this->answer());
        $sent = $this->emails();
        self::assertSame(['amelie@ire.events', 'folake@ire.events', 'ines@ire.events'], Vec\sort(Vec\keys($sent)));

        $link =
            '/app/settings/plan-and-billing?organisation='
            . $this->organisation->getId()->toRfc4122()
            . '&plans=compare&limit=team_seats';
        $english = $sent['folake@ire.events'];
        self::assertSame('Someone has asked about Ire Events\'s plan', $english['subject']);
        self::assertStringStartsWith(
            "Kemi Alade has asked you to look at the plan.\n\nYour plan allows 3 team seats\n5 of 3 team seats · Free plan\n\nCompare plans: ",
            $english['body'],
        );
        self::assertStringEndsWith($link, $english['body']);
        self::assertSame(1, \substr_count($english['body'], '://'));
        $french = $sent['amelie@ire.events'];
        self::assertSame("Ire Events\u{00A0}: une question sur le forfait", $french['subject']);
        self::assertStringContainsString("Votre forfait permet 3 places d’équipe\n", $french['body']);
        self::assertStringContainsString('· forfait Gratuit', $french['body']);
        self::assertStringContainsString('· plan Gratuito', $sent['ines@ire.events']['body']);
        self::assertStringContainsString("Comparer les forfaits\u{00A0}: ", $french['body']);
    }

    #[Test]
    public function aWallAskNamesThePlanThatLiftsTheLimitAndLinksToItsCard(): void
    {
        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member), 'live_events', needed: 3);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        $body = $this->emails()['folake@ire.events']['body'];
        self::assertStringContainsString('Enterprise would let this through.', $body);
        self::assertStringEndsWith('&plans=compare&limit=enterprise', $body);
    }

    #[Test]
    public function peoplePerEventNamesTheEventAndGivesItsOwnCountAndNoOtherFigure(): void
    {
        $event = $this->event('Summer gala');
        $this->seed($event, 62);

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'guests_per_event', $event);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        self::assertStringContainsString(
            "Your plan allows 100 people per event\nEvent: Summer gala\n62 of 100 people · companions count as people · Free plan\n\nCompare plans: ",
            $this->emails()['folake@ire.events']['body'],
        );
    }

    #[Test]
    public function theRaisedLiveLimitEmailUsesEachOwnersLanguageAndTimeZone(): void
    {
        $second = $this->member('amelie@ire.events', 'Amelie Roux', SeededRole::Owner);
        $second->setLocale('fr');
        $second->setTimezone('Europe/Paris');
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->seedLiveEvents();

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member), 'live_events');

        self::assertSame([200, ['owners' => 2]], $this->answer());
        $emails = $this->emails();
        self::assertSame('Someone has asked about Ire Events\'s plan', $emails['folake@ire.events']['subject']);
        self::assertStringStartsWith(
            "Kemi Alade has asked you to look at the plan.\n\nSoirely support raised your limit to 4 live events at once\n"
            . "The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 2.\n"
            . "4 of 4 live events · raised by Soirely support\n\nCompare plans: ",
            $emails['folake@ire.events']['body'],
        );
        self::assertStringEndsWith('&plans=compare&limit=live_events', $emails['folake@ire.events']['body']);
        self::assertStringContainsString('Le support Soirely a relevé votre limite à 4 événements publiés à la fois', $emails['amelie@ire.events']['body']);
        self::assertMatchesRegularExpression('/samedi 19 déc[^\n]*00:59[^\n]*forfait Gratuit permet 2\./u', $emails['amelie@ire.events']['body']);
    }

    #[Test]
    public function theRaisedPeopleLimitEmailKeepsTheEventBeforeItsFigure(): void
    {
        $this->raise(CatalogueLimit::GuestsPerEvent, 150);
        $event = $this->event('Summer gala');
        $this->seed($event, 150);

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'guests_per_event', $event);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        self::assertStringContainsString(
            "Soirely support raised your limit to 150 people per event\n"
            . "The raised limit lasts until Friday 18 Dec at 23:59 GMT. After that, your Free plan allows 100.\n"
            . "Event: Summer gala\n150 of 150 people · companions count as people · raised by Soirely support\n\n",
            $this->emails()['folake@ire.events']['body'],
        );
    }

    #[Test]
    #[TestWith([false])]
    #[TestWith([true])]
    public function theEmailReturnsToThePlansValueAfterARaiseEnds(bool $endedEarly): void
    {
        $override = $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->seedLiveEvents();
        $entitlements = self::service(Entitlements::class);
        $entitlements->of($this->organisation->getId());

        if ($endedEarly) {
            $override->setEndedAt(new DateTimeImmutable('2026-12-14T12:00:00Z'));
            self::em()->flush();
            $entitlements->forget($this->organisation->getId());
        } else {
            self::mockTime(self::RAISE_ENDS_AT);
        }

        $this->ask($this->owner, 'live_events');

        self::assertSame([200, ['owners' => 1]], $this->answer());
        self::assertStringContainsString(
            "Your plan allows 2 live events at once\n4 of 2 live events · Free plan\n\n",
            $this->emails()['folake@ire.events']['body'],
        );
    }

    #[Test]
    #[TestWith([4])]
    #[TestWith([5])]
    public function anActiveRaiseThePlanHasReachedOrOvertakenUsesThePlansEmail(int $allowed): void
    {
        $this->raise(CatalogueLimit::LiveEvents, 4);
        $this->seedLiveEvents();
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        $terms = $subscription->getCatalogueVersion()->getTerms();
        $free = Type\dict(Type\string(), Type\mixed())->coerce($terms['free']);
        $limits = Type\dict(Type\string(), Type\mixed())->coerce($free['limits']);
        $limits['live_events'] = ['kind' => 'hard', 'amount' => $allowed];
        $terms['free'] = [...$free, 'limits' => $limits];
        $now = new DateTimeImmutable('2026-12-14T12:00:00Z');
        $version = new CatalogueVersion(CataloguePart::Plans, 'Expanded Free', $terms, 'Raise the plan limit', 'Soirely', $now, $now);
        self::em()->persist($version);
        $subscription->setCatalogueVersion($version);
        self::em()->flush();
        self::service(Catalogue::class)->forget();

        $this->ask($this->owner, 'live_events');

        self::assertSame([200, ['owners' => 1]], $this->answer());
        self::assertStringContainsString(
            "Your plan allows {$allowed} live events at once\n4 of {$allowed} live events · Free plan\n\n",
            $this->emails()['folake@ire.events']['body'],
        );
    }

    #[Test]
    public function anInviteeStillOnboardingSendsTheAcceptTitleNamingTheInvitedAddressWithNoFigures(): void
    {
        $invitee = $this->account('ada@example.com', 'Ada Obi');
        $invitee->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::invitationTo('ada@example.com', $this->organisation);
        $this->raise(CatalogueLimit::TeamSeats, 5);

        $this->ask($invitee, 'team_seats');

        self::assertSame([200, ['owners' => 1]], $this->answer());
        $body = $this->emails()['folake@ire.events']['body'];
        self::assertStringStartsWith(
            "ada@example.com has asked you to look at the plan.\n\nEvery team seat at Ire Events is in use\n\nCompare plans: ",
            $body,
        );
    }

    #[Test]
    public function anInviteeAsksOnlyAboutTeamSeats(): void
    {
        $invitee = $this->account('ada@example.com', 'Ada Obi');
        self::onboard($invitee, withOrganisation: false);
        self::invitationTo('ada@example.com', $this->organisation);

        $this->ask($invitee, 'live_events');

        self::assertSame(403, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function aNonMemberIsRefusedAndSoIsARequestWithNoSession(): void
    {
        $stranger = $this->account('stranger@example.com', 'Sam Stranger');
        self::onboard($stranger, withOrganisation: false);

        $this->ask($stranger, 'team_seats');
        self::assertSame(403, $this->answer()[0]);

        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');
        $this->client->jsonRequest('POST', $this->path(), ['limit' => 'team_seats']);
        self::assertResponseStatusCodeSame(401);
        self::assertSame([], $this->emails());
    }

    #[Test]
    #[TestWith(['email'])]
    #[TestWith(['event_capacity_reached'])]
    #[TestWith(['nothing'])]
    public function aLimitThatIsNotOneOfTheThreeHardLimitsIsRefused(string $limit): void
    {
        $this->ask($this->owner, $limit);

        self::assertSame(422, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function anotherOrganisationsEventOrNoEventAtAllIsRefused(): void
    {
        $elsewhere = self::organisationFor(self::inviter('other@example.com'));
        $theirs = new Event(
            $elsewhere,
            'Theirs',
            EventType::Wedding,
            new DateTimeImmutable('2030-04-01T12:00:00Z'),
            new DateTimeImmutable('2030-04-01T18:00:00Z'),
            'GBP',
        );
        self::em()->persist($theirs);
        self::em()->flush();

        foreach ([$theirs->getId()->toRfc4122(), null, 'not-an-id'] as $event) {
            $this->ask($this->owner, 'guests_per_event', $event);
            self::assertSame(422, $this->answer()[0], (string) $event);
        }

        self::assertSame([], $this->emails());
    }

    #[Test]
    public function aMemberWhoCannotOpenTheEventIsRefused(): void
    {
        $event = $this->event('Summer gala');

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member), 'guests_per_event', $event);

        self::assertSame(422, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    /** The configured pool is reset between requests, so the budget is held in the test's own storage. */
    #[Test]
    public function theEleventhSendInAnHourIsRefusedWithRetryAfter(): void
    {
        $this->holdBudgetOf(10);

        for ($sent = 0; $sent < 10; ++$sent) {
            $this->ask($this->owner, 'live_events');
            self::assertSame(200, $this->answer()[0]);
        }

        $this->ask($this->owner, 'live_events');

        self::assertSame(429, $this->answer()[0]);
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame(
            10,
            self::service(Connection::class)
                ->fetchOne("SELECT count(*) FROM scheduled_notifications WHERE type = 'mail.plan_ask'"),
        );
    }

    #[Test]
    public function theConfiguredBudgetIsTenAnHour(): void
    {
        $limiter = self::serviceById('limiter.plan_ask', RateLimiterFactory::class)->create('one-person');

        $accepted = 0;
        while ($limiter->consume()->isAccepted() && $accepted < 50) {
            ++$accepted;
        }

        self::assertSame(10, $accepted);
    }

    #[Test]
    public function aPlanWithNoSuchLimitSendsNothing(): void
    {
        $this->holdBudgetOf(1);
        self::service(SubscriptionChanger::class)
            ->changePlan(
                self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId()),
                Plan::Enterprise,
                SubscriptionSource::Invoice,
                ChangedBy::staff('Ada at Soirely', 'Signed'),
            );
        self::em()->flush();

        // Twice on a budget of one: an ask that emails nobody spends none of it.
        for ($asked = 0; $asked < 2; ++$asked) {
            $this->ask($this->owner, 'team_seats');
            self::assertSame([200, ['owners' => 0]], $this->answer());
        }

        self::assertSame([], $this->emails());
    }

    private function holdBudgetOf(int $sends): void
    {
        self::getContainer()->set('limiter.plan_ask', new RateLimiterFactory(
            ['id' => 'plan_ask', 'policy' => 'sliding_window', 'limit' => $sends, 'interval' => '1 hour'],
            new InMemoryStorage(),
        ));
    }

    private function ask(User $as, string $limit, ?string $event = null, ?int $needed = null): void
    {
        $this->client->setServerParameter(
            'HTTP_AUTHORIZATION',
            'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($as),
        );
        $this->client->jsonRequest('POST', $this->path(), [
            'limit' => $limit,
            ...(null === $event ? [] : ['eventId' => $event]),
            ...(null === $needed ? [] : ['needed' => $needed]),
        ]);
    }

    private function path(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/plan-asks';
    }

    /** @return array{0: int, 1: array<string, mixed>} */
    private function answer(): array
    {
        $response = $this->client->getResponse();

        return [
            $response->getStatusCode(),
            Json\typed((string) $response->getContent(), Type\dict(Type\string(), Type\mixed())),
        ];
    }

    /** @return array<string, array{subject: string, body: string}> by address */
    private function emails(): array
    {
        $sent = [];

        foreach (self::service(Connection::class)
            ->fetchAllAssociative(
                "SELECT audience::text AS audience, payload::text AS payload FROM scheduled_notifications WHERE type = 'mail.plan_ask'",
            ) as $row) {
            $address = Json\typed(
                Type\string()->coerce($row['audience']),
                Type\shape(['conditions' => Type\shape(['address' => Type\string()], true)], true),
            )['conditions']['address'];
            $payload = Json\typed(
                Type\string()->coerce($row['payload']),
                Type\shape(['subject' => Type\string(), 'body' => Type\string()], true),
            );
            $sent[$address] = ['subject' => $payload['subject'], 'body' => $payload['body']];
        }

        return $sent;
    }

    private function event(string $name): string
    {
        $event = new Event(
            $this->organisation,
            $name,
            EventType::Wedding,
            new DateTimeImmutable('2030-04-01T12:00:00Z'),
            new DateTimeImmutable('2030-04-01T18:00:00Z'),
            'GBP',
        );
        self::em()->persist($event);
        self::em()->flush();

        return $event->getId()->toRfc4122();
    }

    private function seedLiveEvents(): void
    {
        for ($number = 1; $number <= 4; ++$number) {
            $event = new Event(
                $this->organisation,
                'Gala ' . $number,
                EventType::Wedding,
                new DateTimeImmutable('2026-12-22T12:00:00Z'),
                new DateTimeImmutable('2026-12-22T18:00:00Z'),
                'GBP',
            );
            $event->makeLive(new DateTimeImmutable('2026-12-14T12:00:00Z'));
            self::em()->persist($event);
        }

        self::em()->flush();
    }

    private function raise(CatalogueLimit $limit, int $amount): SupportOverride
    {
        $override = new SupportOverride(
            $this->organisation,
            $limit,
            null,
            $amount,
            new DateTimeImmutable(self::RAISE_ENDS_AT),
            $this->owner,
            'A wedding on Saturday',
            new DateTimeImmutable('2026-12-14T11:00:00Z'),
        );
        self::em()->persist($override);
        self::em()->flush();
        self::service(Entitlements::class)->forget($this->organisation->getId());

        return $override;
    }

    private function seed(string $event, int $people): void
    {
        self::service(Connection::class)
            ->executeStatement(
                "INSERT INTO guests (id, event_id, full_name, name_key, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, :people) AS n",
                ['event' => $event, 'people' => $people],
            );
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function member(string $address, string $name, SeededRole $as): User
    {
        $user = $this->account($address, $name);
        self::onboard($user, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()
            ->getRepository(Role::class)
            ->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
        self::service(MembershipMachine::class)
            ->join($this->organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }
}
