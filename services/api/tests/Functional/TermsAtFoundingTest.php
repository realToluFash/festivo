<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Terms\TermsInForce;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use stdClass;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class TermsAtFoundingTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string EFFECTIVE_ON = '2027-01-15';

    #[Test]
    public function theEntrypointsCheckPassesUnpublishedTerms(): void
    {
        $check = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:terms-in-force:check'));

        self::assertSame(0, $check->execute([]));
        self::assertStringContainsString('Terms in force: not published.', $check->getDisplay());
    }

    #[Test]
    public function unpublishedTermsHaveNoEffectiveDate(): void
    {
        self::assertSame(['effectiveOn' => null], $this->call('GET', '/api/terms', null, null));
    }

    #[Test]
    public function publishedTermsGiveTheirEffectiveDateToAnybody(): void
    {
        $this->publish();

        self::assertSame(['effectiveOn' => self::EFFECTIVE_ON], $this->call('GET', '/api/terms', null, null));
    }

    #[Test]
    public function creatingAnOrganisationAcceptsThePublishedTermsForIt(): void
    {
        $this->publish();
        $user = $this->onboarded('founder@example.com');
        $before = new DateTimeImmutable('-1 second');

        $body = $this->call('POST', '/api/orgs', ['name' => 'Lagos Supper Club', 'countryCode' => 'NG', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseStatusCodeSame(201);
        $acceptance = $this->acceptanceIn(Type\dict(Type\string(), Type\mixed())->coerce($body['organisation']));
        self::assertSame(['id' => $user->getId()->toRfc4122(), 'name' => 'Person'], $acceptance['by']);
        self::assertSame(self::EFFECTIVE_ON, $acceptance['effectiveOn']);
        self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $acceptance['at'], 'ISO 8601 in UTC');
        self::assertGreaterThanOrEqual($before, new DateTimeImmutable($acceptance['at']));
        self::assertLessThanOrEqual(new DateTimeImmutable('+1 second'), new DateTimeImmutable($acceptance['at']));
    }

    #[Test]
    public function savingADetailsScreenThatFoundsAnOrganisationAcceptsTheTerms(): void
    {
        $this->publish();
        $user = self::service(UserRegistrar::class)->register('details@example.com', 'Person', self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::em()->flush();

        $this->call('PATCH', '/api/auth/complete-profile', ['name' => 'Ada Okeke', 'organisationName' => 'Okafor Family', 'countryCode' => 'NG', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseIsSuccessful();
        $organisation = self::em()->getRepository(Organisation::class)->findOneBy(['name' => 'Okafor Family']) ?? self::fail('not founded');
        self::assertSame($user, $organisation->getTermsAcceptedBy());
        self::assertSame(self::EFFECTIVE_ON, $organisation->getTermsAccepted()?->format('Y-m-d'));
        self::assertNotNull($organisation->getTermsAcceptedAt());
    }

    #[Test]
    public function whileTheTermsAreUnpublishedFoundingRecordsNothing(): void
    {
        $user = $this->onboarded('early@example.com');

        $body = $this->call('POST', '/api/orgs', ['name' => 'Early Events', 'countryCode' => 'NG', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseStatusCodeSame(201);
        $created = Type\dict(Type\string(), Type\mixed())->coerce($body['organisation']);
        self::assertArrayHasKey('termsAcceptance', $created, 'an owner is told there is none');
        self::assertNull($created['termsAcceptance']);
        $organisation = self::em()->find(Organisation::class, Uuid::fromString(Type\string()->coerce($created['id']))) ?? self::fail('not stored');
        self::assertNull($organisation->getTermsAcceptedAt());
        self::assertNull($organisation->getTermsAccepted());
        self::assertNull($organisation->getTermsAcceptedBy());
    }

    /** A build without the line, or a screen opened before the Terms changed, showed no sentence for these Terms. */
    #[Test]
    public function aScreenThatShowedOtherTermsOrNoneRecordsNothing(): void
    {
        $this->publish();
        $user = $this->onboarded('unshown@example.com');
        $this->client->disableReboot();

        foreach (['None' => null, 'Older' => '2026-06-01'] as $name => $shown) {
            $body = $this->call('POST', '/api/orgs', ['name' => $name . ' Events', 'countryCode' => 'NG', 'timezone' => 'Africa/Lagos', 'termsAccepted' => $shown], $user);

            self::assertResponseStatusCodeSame(201);
            self::assertNull(Type\dict(Type\string(), Type\mixed())->coerce($body['organisation'])['termsAcceptance'] ?? null, $name);
        }
    }

    #[Test]
    public function aRefusedCreationRecordsNothing(): void
    {
        $this->publish();
        $user = $this->onboarded('blank@example.com');
        $accepted = $this->acceptedCount();

        $this->call('POST', '/api/orgs', ['name' => '  ', 'countryCode' => 'NG', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseStatusCodeSame(422);
        self::assertSame($accepted, $this->acceptedCount());
    }

    #[Test]
    public function onlyAnOwnerIsGivenTheAcceptance(): void
    {
        $this->publish();
        $owner = self::service(UserRegistrar::class)->register('owner@example.com', 'Person', self::PASSWORD)->user;
        self::onboard($owner, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Shared Events', 'NG', 'Africa/Lagos', self::EFFECTIVE_ON);
        self::em()->flush();
        $organisationId = $organisation->getId()->toRfc4122();
        $members = [];

        foreach ([SeededRole::Admin, SeededRole::Member] as $seeded) {
            $members[$seeded->value] = $this->onboarded($seeded->value . '@example.com');
            $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $seeded]) ?? self::fail('no role');
            self::em()->persist(new Membership($organisation, $members[$seeded->value], $role, MembershipStatus::Active, new DateTimeImmutable()));
        }

        self::em()->flush();

        self::assertSame(self::EFFECTIVE_ON, $this->acceptanceIn($this->listedTo($owner, $organisationId))['effectiveOn']);

        foreach ($members as $seeded => $member) {
            self::assertArrayNotHasKey('termsAcceptance', $this->listedTo($member, $organisationId), $seeded . ' is told nothing about it');
        }
    }

    /** @return array<string, mixed> */
    private function listedTo(User $user, string $organisationId): array
    {
        $listed = Type\shape(['organisations' => Type\vec(Type\dict(Type\string(), Type\mixed()))], true)->coerce($this->call('GET', '/api/orgs', null, $user))['organisations'];

        foreach ($listed as $organisation) {
            if ($organisationId === $organisation['id']) {
                return $organisation;
            }
        }

        self::fail('not listed');
    }

    private function publish(): void
    {
        self::getContainer()->set(TermsInForce::class, new TermsInForce(self::EFFECTIVE_ON));
    }

    private function onboarded(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user);
        self::em()->flush();

        return $user;
    }

    private function acceptedCount(): int
    {
        return (int) self::em()->createQuery('SELECT COUNT(o.id) FROM ' . Organisation::class . ' o WHERE o.termsAcceptedAt IS NOT NULL')->getSingleScalarResult();
    }

    /**
     * @param array<string, mixed> $organisation
     *
     * @return array{by: array{id: string, name: string}, at: string, effectiveOn: string}
     */
    private function acceptanceIn(array $organisation): array
    {
        return Type\shape([
            'by' => Type\shape(['id' => Type\string(), 'name' => Type\string()]),
            'at' => Type\string(),
            'effectiveOn' => Type\string(),
        ])->coerce($organisation['termsAcceptance'] ?? null);
    }

    /**
     * @param ?array<string, ?string> $body
     *
     * @return array<string, mixed>
     */
    private function call(string $method, string $path, ?array $body, ?User $as): array
    {
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => null === $as ? '' : 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($as),
        ], content: null === $body ? null : Json\encode($body ?: new stdClass()));

        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }
}
