<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\CatalogueVersion;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\CataloguePart;
use App\Enum\SupportPermission;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-147458: support moves one organisation's subscription onto another plans version, as the command-line move moves each it takes. */
final class SupportPlansVersionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private User $staff;
    private Organisation $organisation;
    private Organisation $other;
    private string $founded;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-01-05T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Funmi Adeyemi');
        $this->organisation = $this->organisation($this->owner, 'Ìrè Events');
        $this->other = $this->organisation($this->account('tunde@lagos.events', 'Tunde Bakare'), 'Lagos Events');
        $this->founded = $this->subscriptionOf($this->organisation)->getCatalogueVersion()->getName();
        $this->staff = $this->account('ana@soirely.test', 'Ana Lima');
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function staffMoveOnlyThisSubscriptionAtOnceWithOneHistoryLineAndAnAuditEntryForSoirelySupport(): void
    {
        $this->publish('Promised December terms');
        $plan = $this->subscriptionOf($this->organisation)->getPlan();
        $periodStart = $this->subscriptionOf($this->organisation)->getPeriodStart()->format(\DATE_ATOM);
        $this->signIn($this->staff);

        $this->client->request('GET', $this->path('/plans-versions'));
        self::assertResponseIsSuccessful();
        $versions = Type\vec(Type\shape(['name' => Type\string(), 'publishedAt' => Type\string(), 'inForce' => Type\bool(), 'on' => Type\bool()]))->coerce($this->body()['versions']);
        self::assertSame(['Promised December terms', true, false], [$versions[0]['name'], $versions[0]['inForce'], $versions[0]['on']], 'newest first, and in force');
        self::assertContains(['name' => $this->founded, 'on' => true], Vec\map($versions, static fn (array $version): array => ['name' => $version['name'], 'on' => $version['on']]));

        $this->move('Promised December terms', '  Promised December’s terms, ticket 4311 ');
        self::assertResponseStatusCodeSame(204);

        self::em()->clear();
        $moved = $this->subscriptionOf($this->organisation);
        self::assertSame('Promised December terms', $moved->getCatalogueVersion()->getName());
        self::assertSame([$plan, $periodStart], [$moved->getPlan(), $moved->getPeriodStart()->format(\DATE_ATOM)], 'its plan and period stay as they are');
        self::assertSame($this->founded, $this->subscriptionOf($this->other)->getCatalogueVersion()->getName(), 'only this subscription moves');

        $this->client->request('GET', $this->path('/subscription'));
        $history = Type\vec(Type\shape(['kind' => Type\string(), 'from' => Type\nullable(Type\string()), 'to' => Type\nullable(Type\string()), 'agent' => Type\mixed()], true))->coerce($this->body()['history']);
        $lines = Vec\filter($history, static fn (array $change): bool => 'catalogue_version' === $change['kind']);
        self::assertSame([[$this->founded, 'Promised December terms', ['name' => 'Ana Lima', 'reason' => 'Promised December’s terms, ticket 4311']]], Vec\map($lines, static fn (array $change): array => [$change['from'], $change['to'], $change['agent']]));

        $audit = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\string(), 'organisation_id' => Type\string(), 'changes' => Type\string(), 'occurred_at' => Type\string()], true)->coerce(self::em()->getConnection()->fetchAssociative(
            'SELECT actor_type, actor_label, organisation_id::text AS organisation_id, changes::text AS changes, occurred_at::text AS occurred_at FROM audit_entries WHERE action = ?',
            [CatalogueKeeper::ONE_MOVED],
        ));
        self::assertSame(['agent', 'Ana Lima', $this->organisation->getId()->toRfc4122()], [$audit['actor_type'], $audit['actor_label'], $audit['organisation_id']]);
        self::assertSame(['plansVersion' => [$this->founded, 'Promised December terms'], 'reason' => [null, 'Promised December’s terms, ticket 4311']], Json\decode($audit['changes']));
        self::assertNotSame('', $audit['occurred_at']);

        $this->move('Promised December terms', 'Again');
        self::assertResponseStatusCodeSame(409);
        self::assertSame('already_on', $this->body()['plansVersion'] ?? null, 'the version it is on is refused');
    }

    #[Test]
    public function aVersionWithdrawnSinceTheListLoadedOrAMissingReasonIsRefusedAndNothingChanges(): void
    {
        $gone = $this->publish('Published by mistake');
        self::service(CatalogueKeeper::class)->withdraw($gone, 'Published by mistake', 'Ada at Soirely');
        $audited = $this->audited();
        $this->signIn($this->staff);

        $this->move('Published by mistake', 'Ticket 4319');
        self::assertResponseStatusCodeSame(409);
        self::assertSame('withdrawn', $this->body()['plansVersion'] ?? null);

        $this->publish('Promised December terms');
        $this->move('Promised December terms', '   ');
        self::assertResponseStatusCodeSame(422);

        self::em()->clear();
        self::assertSame($this->founded, $this->subscriptionOf($this->organisation)->getCatalogueVersion()->getName());
        self::assertSame($audited + 1, $this->audited(), 'only the publish was audited');
    }

    #[Test]
    public function itsOwnerAndAnAccountWithoutTheBillingPermissionFindNothing(): void
    {
        $this->publish('Promised December terms');
        foreach ([$this->owner, $this->account('bola@soirely.test', 'Bola Ade')] as $who) {
            $this->signIn($who);
            $this->move('Promised December terms', 'Ticket 4311');
            self::assertResponseStatusCodeSame(404);
            $this->client->request('GET', $this->path('/plans-versions'));
            self::assertResponseStatusCodeSame(404);
        }

        self::em()->clear();
        self::assertSame($this->founded, $this->subscriptionOf($this->organisation)->getCatalogueVersion()->getName());
    }

    private function publish(string $name): CatalogueVersion
    {
        $terms = $this->subscriptionOf($this->organisation)->getCatalogueVersion()->getTerms();

        return self::service(CatalogueKeeper::class)->publish(CataloguePart::Plans, $name, $terms, 'For sc-147458', 'Ada at Soirely');
    }

    private function move(string $to, string $reason): void
    {
        $this->client->request('POST', $this->path('/plans-version'), server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['to' => $to, 'reason' => $reason]));
    }

    private function audited(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries'));
    }

    private function subscriptionOf(Organisation $organisation): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($organisation->getId());
    }

    private function organisation(User $owner, string $called): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($owner, $called, 'US', 'UTC');
        self::em()->flush();

        return $organisation;
    }

    /** @return array<string, mixed> */
    private function body(): array
    {
        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $card): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing' . $card;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
