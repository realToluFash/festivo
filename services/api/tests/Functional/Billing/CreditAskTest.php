<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\InvitesPeople;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;

/** sc-114844: somebody short of credits who cannot add them has each owner emailed the link to Plan and billing. */
final class CreditAskTest extends ApiTestCase
{
    use InvitesPeople;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $event;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();

        $this->owner = $this->account('folake@ire.events', 'Folake Ade');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)
            ->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->event = $this->event('Summer gala');
    }

    #[Test]
    public function oneOwnerIsSentTheLinkToPlanAndBillingNamingWhoAskedAndTheEvent(): void
    {
        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), $this->event);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        $email = $this->emails()['folake@ire.events'];
        self::assertSame('Someone at Ire Events has asked for credits', $email['subject']);
        self::assertStringStartsWith('Kemi Alade has asked you to add credits.', $email['body']);
        self::assertStringContainsString("\n\nEvent: Summer gala\n\nPlan and billing: ", $email['body']);
        self::assertStringEndsWith(
            '/app/settings/plan-and-billing?organisation=' . $this->organisation->getId()->toRfc4122(),
            $email['body'],
        );
    }

    #[Test]
    public function eachOfTwoOwnersIsSentOneAndTheAnswerCountsThem(): void
    {
        $this->member('amelie@ire.events', 'Amelie Roux', SeededRole::Owner);

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), $this->event);

        self::assertSame([200, ['owners' => 2]], $this->answer());
        self::assertSame(['amelie@ire.events', 'folake@ire.events'], Vec\sort(Vec\keys($this->emails())));
    }

    #[Test]
    public function aMemberWhoCanOnlyViewTheEventIsSentTheLinkToo(): void
    {
        $ada = $this->member('ada@ire.events', 'Ada Obi', SeededRole::Member);
        self::onEvent($ada, $this->event, EventRole::CanView);

        $this->ask($ada, $this->event);

        self::assertSame([200, ['owners' => 1]], $this->answer());
        self::assertStringStartsWith('Ada Obi has asked you to add credits.', $this->emails()['folake@ire.events']['body']);
    }

    #[Test]
    public function aMemberWhoCannotOpenTheEventIsRefused(): void
    {
        $this->ask($this->member('ada@ire.events', 'Ada Obi', SeededRole::Member), $this->event);

        self::assertSame(422, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function aMemberWhoOpensTheEventButCannotSeeItsStaffIsRefused(): void
    {
        $ada = $this->member('ada@ire.events', 'Ada Obi', SeededRole::Member);
        self::onEvent($ada, $this->event, EventRole::CanWorkFloor);

        $this->ask($ada, $this->event);

        self::assertSame(422, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function whoeverHoldsBillingManageIsRefusedAndSentNothing(): void
    {
        $this->ask($this->owner, $this->event);

        self::assertSame(403, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function aNonMemberIsRefusedAndSentNothing(): void
    {
        $stranger = $this->account('stranger@example.com', 'Sam Stranger');
        self::onboard($stranger, withOrganisation: false);

        $this->ask($stranger, $this->event);

        self::assertSame(403, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function anotherOrganisationsEventIsRefused(): void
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

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), $theirs->getId()->toRfc4122());

        self::assertSame(422, $this->answer()[0]);
        self::assertSame([], $this->emails());
    }

    /** The configured pool is reset between requests, so the budget is held in the test's own storage. */
    #[Test]
    public function aPlanAskAndTheCreditAsksShareTenAnHourAndTheEleventhIsRefusedWithRetryAfter(): void
    {
        $this->holdBudgetOf(10);
        $kemi = $this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin);

        $this->askAboutPlan($kemi);
        self::assertSame(200, $this->answer()[0]);

        for ($sent = 0; $sent < 9; ++$sent) {
            $this->ask($kemi, $this->event);
            self::assertSame(200, $this->answer()[0]);
        }

        $this->ask($kemi, $this->event);

        self::assertSame(429, $this->answer()[0]);
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame(
            10,
            self::service(Connection::class)
                ->fetchOne("SELECT count(*) FROM scheduled_notifications WHERE type = 'mail.plan_ask'"),
        );
    }

    private function holdBudgetOf(int $sends): void
    {
        self::getContainer()->set('limiter.plan_ask', new RateLimiterFactory(
            ['id' => 'plan_ask', 'policy' => 'sliding_window', 'limit' => $sends, 'interval' => '1 hour'],
            new InMemoryStorage(),
        ));
    }

    private function ask(User $as, string $event): void
    {
        $this->as($as);
        $this->client->jsonRequest('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/credit-asks', ['eventId' => $event]);
    }

    private function askAboutPlan(User $as): void
    {
        $this->as($as);
        $this->client->jsonRequest('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/plan-asks', ['limit' => 'live_events']);
    }

    private function as(User $user): void
    {
        $this->client->setServerParameter(
            'HTTP_AUTHORIZATION',
            'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user),
        );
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
                "SELECT audience::text AS audience, payload::text AS payload FROM scheduled_notifications WHERE type = 'mail.plan_ask' AND payload->>'subject' LIKE '%credits%'",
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
