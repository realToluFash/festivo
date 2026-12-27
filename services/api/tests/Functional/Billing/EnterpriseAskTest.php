<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-72241: Ask an owner on a locked Enterprise page emails the owners once in 24 hours for the organisation. */
final class EnterpriseAskTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));

        $this->owner = $this->account('folake@ire.events', 'Folake Ade');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)
            ->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
    }

    #[Test]
    public function anAdminSendsEachOwnerOneEmailNamingThePageAndLinkingToEnterprise(): void
    {
        $second = $this->member('amelie@ire.events', 'Amelie Roux', SeededRole::Owner);
        $second->setLocale('fr');
        self::em()->flush();

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'audit_log');

        self::assertSame([200, ['sent' => true, 'owners' => 2]], $this->answer());
        $sent = $this->emails();
        self::assertSame(['amelie@ire.events', 'folake@ire.events'], Vec\sort(Vec\keys($sent)));
        self::assertStringStartsWith(
            "Kemi Alade has asked you to look at the plan.\n\nAudit log is available on Enterprise\n\nCompare plans: ",
            $sent['folake@ire.events']['body'],
        );
        self::assertStringEndsWith(
            '/app/settings/plan-and-billing?organisation='
            . $this->organisation->getId()->toRfc4122()
            . '&plans=compare&limit=enterprise',
            $sent['folake@ire.events']['body'],
        );
    }

    #[Test]
    public function eachLockedPageHasItsOwnTitle(): void
    {
        $admin = $this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin);
        $titles = [
            'data_and_control' => 'Data and control is available on Enterprise',
            'email_domains' => 'Email domains are available on Enterprise',
        ];

        foreach ($titles as $page => $title) {
            self::service(Connection::class)->executeStatement('DELETE FROM scheduled_notifications');
            self::service(Connection::class)->executeStatement('UPDATE subscriptions SET enterprise_ask_sent_at = NULL');
            $this->ask($admin, $page);

            self::assertSame([200, ['sent' => true, 'owners' => 1]], $this->answer());
            self::assertStringContainsString("\n\n{$title}\n\n", $this->emails()['folake@ire.events']['body']);
        }
    }

    #[Test]
    public function freeDoesNotAskForGuestDataDeletionWhenItsPlanIncludesIt(): void
    {
        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'guest_data_deletion');

        self::assertSame(403, $this->client->getResponse()->getStatusCode());
        self::assertSame(0, $this->sentCount());
    }

    #[Test]
    public function freeOnAnOlderCatalogueCanStillAskAboutGuestDataDeletion(): void
    {
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-12-13 enterprise trial') ?? self::fail('The older plans version is missing.');
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::service(SubscriptionChanger::class)->moveToCatalogueVersion([$subscription], $version, ChangedBy::staff('Ada at Soirely', 'For this test'));
        self::em()->flush();

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'guest_data_deletion');

        self::assertSame([200, ['sent' => true, 'owners' => 1]], $this->answer());
        self::assertStringContainsString('Deleting guest data after an event is available on Enterprise', $this->emails()['folake@ire.events']['body']);
    }

    #[Test]
    public function aSecondAskWithin24HoursSendsNothingWhoeverAsksFromWhicheverPage(): void
    {
        $admin = $this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin);
        $other = $this->member('tunde@ire.events', 'Tunde Bello', SeededRole::Admin);

        $this->ask($admin, 'email_domains');
        self::assertSame([200, ['sent' => true, 'owners' => 1]], $this->answer());

        self::mockTime(new DateTimeImmutable('2027-02-01T08:00:00Z'));
        $this->ask($admin, 'email_domains');
        self::assertSame([200, ['sent' => false, 'owners' => 1]], $this->answer());
        $this->ask($other, 'email_domains');
        self::assertSame([200, ['sent' => false, 'owners' => 1]], $this->answer());
        $this->ask($admin, 'audit_log');
        self::assertSame([200, ['sent' => false, 'owners' => 1]], $this->answer());
        self::assertSame(1, $this->sentCount());

        // The asks that sent nothing did not restart the 24 hours.
        self::mockTime(new DateTimeImmutable('2027-02-01T09:01:00Z'));
        $this->ask($other, 'data_and_control');
        self::assertSame([200, ['sent' => true, 'owners' => 1]], $this->answer());
        self::assertSame(2, $this->sentCount());
    }

    #[Test]
    public function aMemberIsRefused(): void
    {
        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Member), 'audit_log');

        self::assertSame(403, $this->client->getResponse()->getStatusCode());
        self::assertSame(0, $this->sentCount());
    }

    #[Test]
    public function anEnterpriseOrganisationIsRefused(): void
    {
        $this->changePlan(Plan::Enterprise);

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'audit_log');

        self::assertSame(403, $this->client->getResponse()->getStatusCode());
        self::assertSame(0, $this->sentCount());
    }

    #[Test]
    public function anOrganisationThatLeftEnterpriseIsAcceptedFromItsAuditLog(): void
    {
        $this->member('amelie@ire.events', 'Amelie Roux', SeededRole::Owner);
        $this->changePlan(Plan::Enterprise);
        $this->changePlan(Plan::Free);

        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'audit_log');

        self::assertSame([200, ['sent' => true, 'owners' => 2]], $this->answer());
        self::assertSame(['amelie@ire.events', 'folake@ire.events'], Vec\sort(Vec\keys($this->emails())));
        self::assertSame(2, $this->sentCount());
    }

    #[Test]
    public function aPageNobodyCanLockIsRefused(): void
    {
        $this->ask($this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin), 'members');

        self::assertSame(422, $this->client->getResponse()->getStatusCode());
    }

    #[Test]
    public function aLimitsAskOwnerStillHasNoTwentyFourHours(): void
    {
        $admin = $this->member('kemi@ire.events', 'Kemi Alade', SeededRole::Admin);
        $this->ask($admin, 'audit_log');

        $this->client->jsonRequest('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/plan-asks', ['limit' => 'team_seats']);

        self::assertSame([200, ['owners' => 1]], $this->answer());
    }

    private function changePlan(Plan $plan): void
    {
        self::service(SubscriptionChanger::class)
            ->changePlan(
                self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId()),
                $plan,
                SubscriptionSource::Invoice,
                ChangedBy::staff('Ada at Soirely', 'Signed'),
            );
        self::em()->flush();
    }

    private function ask(User $as, string $page): void
    {
        $this->client->setServerParameter(
            'HTTP_AUTHORIZATION',
            'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($as),
        );
        $this->client->jsonRequest(
            'POST',
            '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/enterprise-asks',
            ['page' => $page],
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

    private function sentCount(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            "SELECT count(*) FROM scheduled_notifications WHERE type = 'mail.plan_ask'",
        ));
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
