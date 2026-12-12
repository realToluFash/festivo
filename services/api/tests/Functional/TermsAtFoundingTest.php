<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationCreator;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Terms\TermsInForce;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Repository\TermsAcceptanceRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\RefusingRateLimiterFactory;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use stdClass;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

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

        $body = $this->call('POST', '/api/orgs', ['name' => 'Lagos Supper Club', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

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

        $this->call('PATCH', '/api/auth/complete-profile', ['name' => 'Ada Okeke', 'organisationName' => 'Okafor Family', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseIsSuccessful();
        $organisation = self::em()->getRepository(Organisation::class)->findOneBy(['name' => 'Okafor Family']) ?? self::fail('not founded');
        $record = self::service(TermsAcceptanceRepository::class)->findOneOf($organisation) ?? self::fail('not recorded');
        self::assertEquals($user->getId(), $record->getAccountId());
        self::assertSame('Ada Okeke', $record->getName(), 'the name this screen saved, not the one at sign-up');
        self::assertSame('details@example.com', $record->getEmailAddress());
        self::assertSame(self::EFFECTIVE_ON, $record->getEffectiveOn()->format('Y-m-d'));
    }

    #[Test]
    public function whileTheTermsAreUnpublishedFoundingRecordsNothing(): void
    {
        $user = $this->onboarded('early@example.com');

        $body = $this->call('POST', '/api/orgs', ['name' => 'Early Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseStatusCodeSame(201);
        $created = Type\dict(Type\string(), Type\mixed())->coerce($body['organisation']);
        self::assertArrayHasKey('termsAcceptance', $created, 'an owner is told there is none');
        self::assertNull($created['termsAcceptance']);
        self::assertSame(0, $this->acceptedCount());
    }

    /** A build without the line, a screen whose read of the Terms failed, or one opened before the Terms changed (sc-158263). */
    #[Test]
    public function aPressThatDidNotAcceptTheTermsInForceFoundsNothing(): void
    {
        $this->publish();
        $user = $this->onboarded('unshown@example.com');
        $this->client->disableReboot();
        $before = $this->founded();

        foreach (['None' => null, 'Older' => '2026-06-01', 'Later' => '2027-02-01'] as $name => $shown) {
            $body = $this->call('POST', '/api/orgs', ['name' => $name . ' Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => $shown], $user);

            self::assertResponseStatusCodeSame(409);
            self::assertSame(ErrorCode::TermsNotAccepted->type(), $body['type'] ?? null, $name);
            self::assertSame(self::EFFECTIVE_ON, $body['termsInForce'] ?? null, $name);
        }

        self::assertSame($before, $this->founded());
    }

    #[Test]
    public function pressingAgainForTheTermsTheRefusalNamedFoundsAndRecordsThem(): void
    {
        $this->publish();
        $user = $this->onboarded('again@example.com');
        $this->client->disableReboot();

        $refusal = $this->call('POST', '/api/orgs', ['name' => 'Again Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos'], $user);
        $body = $this->call('POST', '/api/orgs', ['name' => 'Again Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => Type\string()->coerce($refusal['termsInForce'] ?? null)], $user);

        self::assertResponseStatusCodeSame(201);
        self::assertSame(self::EFFECTIVE_ON, $this->acceptanceIn(Type\dict(Type\string(), Type\mixed())->coerce($body['organisation']))['effectiveOn']);
    }

    #[Test]
    public function aRefusedPressSpendsNothingFromTheLimit(): void
    {
        $this->publish();
        $user = $this->onboarded('limit@example.com');
        $this->client->disableReboot();

        for ($press = 0; $press < 6; ++$press) {
            $this->call('POST', '/api/orgs', ['name' => 'Refused Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos'], $user);
            self::assertResponseStatusCodeSame(409);
        }

        $this->call('POST', '/api/orgs', ['name' => 'At Last', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

        self::assertResponseStatusCodeSame(201);
    }

    #[Test]
    public function theFieldsAreCheckedBeforeTheTerms(): void
    {
        $this->publish();
        $user = $this->onboarded('order@example.com');
        $this->client->disableReboot();

        foreach (['  ' => 'GB', 'Nowhere Events' => '', Str\repeat('a', 101) => 'GB'] as $name => $country) {
            $this->call('POST', '/api/orgs', ['name' => $name, 'countryCode' => $country, 'timezone' => 'Africa/Lagos'], $user);
            self::assertResponseStatusCodeSame(422);
        }
    }

    #[Test]
    public function theLimitIsCheckedBeforeTheTerms(): void
    {
        $this->publish();
        $user = $this->onboarded('limited@example.com');
        self::getContainer()->set('limiter.organisation_create_account', new RefusingRateLimiterFactory());
        $this->call('POST', '/api/orgs', ['name' => 'Limited Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos'], $user);

        self::assertResponseStatusCodeSame(429);
    }

    #[Test]
    public function aDetailsScreenThatWouldFoundIsRefusedAndSavesNothing(): void
    {
        $this->publish();
        $user = self::service(UserRegistrar::class)->register('refused-details@example.com', 'Person', self::PASSWORD)->user;
        $user->getPrimaryEmailAddress()?->setVerifiedAt(new DateTimeImmutable());
        self::em()->flush();
        $this->client->disableReboot();
        $before = $this->founded();
        $details = ['name' => 'Ada Okeke', 'organisationName' => 'Okafor Family', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'phoneCountryCode' => 'NG', 'phoneNumber' => '08031234567', 'termsAccepted' => '2026-06-01'];

        $body = $this->call('PATCH', '/api/auth/complete-profile', $details, $user);

        self::assertResponseStatusCodeSame(409);
        self::assertSame(ErrorCode::TermsNotAccepted->type(), $body['type'] ?? null);
        self::assertSame(self::EFFECTIVE_ON, $body['termsInForce'] ?? null);
        self::assertSame($before, $this->founded());
        self::em()->clear();
        $stored = self::em()->find(User::class, $user->getId()) ?? self::fail('no account');
        self::assertSame(['Person', null], [$stored->getName(), $stored->getPrimaryPhoneNumber()?->getNumber()]);

        $this->call('PATCH', '/api/auth/complete-profile', [...$details, 'organisationName' => '  '], $user);

        self::assertResponseStatusCodeSame(422, 'a field is refused as today, before the Terms');
    }

    #[Test]
    public function whileTheTermsAreUnpublishedAnyPressFoundsAndRecordsNothing(): void
    {
        $user = $this->onboarded('unpublished@example.com');
        $this->client->disableReboot();

        foreach (['None' => null, 'Withdrawn' => self::EFFECTIVE_ON, 'Other' => '2026-06-01'] as $name => $shown) {
            $this->call('POST', '/api/orgs', ['name' => $name . ' Events', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => $shown], $user);

            self::assertResponseStatusCodeSame(201, $name);
        }

        self::assertSame(0, $this->acceptedCount());
    }

    #[Test]
    public function aRefusedCreationRecordsNothing(): void
    {
        $this->publish();
        $user = $this->onboarded('blank@example.com');
        $accepted = $this->acceptedCount();

        $this->call('POST', '/api/orgs', ['name' => '  ', 'countryCode' => 'GB', 'timezone' => 'Africa/Lagos', 'termsAccepted' => self::EFFECTIVE_ON], $user);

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

    /** @return array{int, int, int, int} organisations, memberships, acceptances and `organisation.created` entries */
    private function founded(): array
    {
        return [
            self::em()->getRepository(Organisation::class)->count([]),
            self::em()->getRepository(Membership::class)->count([]),
            $this->acceptedCount(),
            self::em()->getRepository(AuditEntry::class)->count(['action' => OrganisationCreator::CREATED]),
        ];
    }

    private function acceptedCount(): int
    {
        return self::service(TermsAcceptanceRepository::class)->count([]);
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
