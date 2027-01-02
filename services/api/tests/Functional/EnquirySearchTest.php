<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SeededRole;
use App\Repository\MembershipRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

final class EnquirySearchTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = $this->registered('harriet@kew.events', 'Harriet Cole');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Kew Events', 'GB', 'Europe/London');
        self::service(EntityManagerInterface::class)->flush();
        $this->moveTo(Plan::Enterprise);
    }

    /** @return iterable<string, array{string}> */
    public static function ukFormats(): iterable
    {
        foreach (['07400 123456', '+44 7400 123456', '447400123456', '0044 7400 123456', '(07400) 123-456'] as $typed) {
            yield $typed => [$typed];
        }
    }

    #[Test]
    #[DataProvider('ukFormats')]
    public function aNumberTypedAnyWayFindsTheEnquiryReadWithTheOrganisationsCountry(string $typed): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Ada Okafor', 'phoneNumber' => '+44 7400 123456', 'phoneCountryCode' => 'GB']);
        $this->create(['clientName' => 'Femi Bello', 'phoneNumber' => '07400 654321', 'phoneCountryCode' => 'GB']);

        self::assertSame(['Ada Okafor'], $this->found($typed));
    }

    #[Test]
    public function anotherCountrysNumberMatchesWithItsCodeAndNotInItsNationalFormat(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Chidi Eze', 'phoneNumber' => '0803 555 0142', 'phoneCountryCode' => 'NG']);

        self::assertSame(['Chidi Eze'], $this->found('+234 803 555 0142'));
        self::assertSame(['Chidi Eze'], $this->found('00234 803 555 0142'));
        self::assertSame([], $this->found('0803 555 0142'));
    }

    #[Test]
    public function partOfANumberFindsNothingByPhone(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Ada Okafor', 'phoneNumber' => '+44 7400 123456', 'phoneCountryCode' => 'GB']);

        self::assertSame([], $this->found('7400 123'));
    }

    #[Test]
    public function anEmailMatchesWholeInAnyCaseAndPartOfOneFindsNothing(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Ada Okafor', 'email' => 'ada@example.com']);

        self::assertSame(['Ada Okafor'], $this->found(' ADA@Example.com '));
        self::assertSame([], $this->found('example.com'));
        self::assertSame([], $this->found('ada@'));
    }

    #[Test]
    public function aNameMatchesAnyPartIgnoringCaseAndAccentsAndNotesAreNotSearched(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Lucía Pérez', 'email' => 'lucia@example.com', 'note' => 'Wants a marquee by the river.']);
        $this->create(['clientName' => 'Ada Okafor', 'email' => 'ada@example.com', 'where' => 'Marquee at Kew']);

        self::assertSame(['Lucía Pérez'], $this->found('lucia'));
        self::assertSame(['Ada Okafor'], $this->found('OKA'));
        self::assertSame([], $this->found('marquee'));
        self::assertSame([], $this->found('a'));
    }

    #[Test]
    public function resultsCoverEveryTabGroupedWithTheirCounts(): void
    {
        $this->signIn($this->owner);
        $lost = $this->create(['clientName' => 'Ada Okafor', 'email' => 'ada@example.com']);
        $this->send('POST', $this->path() . '/' . Type\string()->coerce($lost['id']) . '/close', ['reason' => 'budget']);
        self::assertResponseIsSuccessful();
        $this->create(['clientName' => 'Femi Okafor', 'email' => 'femi@example.com']);
        $this->create(['clientName' => 'Ada Okafor', 'phoneNumber' => '07400 123456', 'phoneCountryCode' => 'GB']);
        $this->create(['clientName' => 'Bisi Adeyemi', 'email' => 'bisi@example.com']);

        $body = $this->search('oka');
        self::assertSame(3, $body['total']);
        self::assertSame(['open' => 2, 'won' => 0, 'lost' => 1], $body['counts']);
        $results = Type\dict(Type\string(), Type\vec(Type\shape(['clientName' => Type\string(), 'status' => Type\string()], true)))->coerce($body['results']);
        self::assertSame(['Ada Okafor', 'Femi Okafor'], Vec\map($results['open'], static fn (array $row): string => $row['clientName']));
        self::assertSame([], $results['won']);
        self::assertSame(['lost'], Vec\map($results['lost'], static fn (array $row): string => $row['status']));
    }

    #[Test]
    public function aMemberFindsNothingOfAnotherPersonsEnquiryAndAssignedToMeNarrowsAnOwners(): void
    {
        $member = $this->joined('kemi@kew.events', 'Kemi Bello', SeededRole::Member);
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Ada Okafor', 'phoneNumber' => '07400 123456', 'phoneCountryCode' => 'GB', 'email' => 'ada@example.com']);
        $this->create(['clientName' => 'Ada Bello', 'email' => 'bello@example.com', 'assignedTo' => $this->membershipOf($member)->getId()->toRfc4122()]);

        self::assertSame(['Ada Okafor'], $this->found('ada', true));
        self::assertSame(['Ada Bello', 'Ada Okafor'], $this->found('ada'));

        $this->signIn($member);

        foreach (['Okafor', '07400 123456', 'ada@example.com'] as $typed) {
            $body = $this->search($typed);
            self::assertSame([0, ['open' => 0, 'won' => 0, 'lost' => 0]], [$body['total'], $body['counts']], $typed);
        }

        $body = $this->search('ada', true);
        self::assertSame([1, ['open' => 1, 'won' => 0, 'lost' => 0], true], [$body['total'], $body['counts'], $body['mine']]);
    }

    #[Test]
    public function aChangedPhoneIsFoundByItsNewNumberOnly(): void
    {
        $this->signIn($this->owner);
        $enquiry = $this->create(['clientName' => 'Ada Okafor', 'phoneNumber' => '07400 123456', 'phoneCountryCode' => 'GB']);
        $this->send('PATCH', $this->path() . '/' . Type\string()->coerce($enquiry['id']), ['phoneNumber' => '07400 999888', 'phoneCountryCode' => 'GB']);
        self::assertResponseIsSuccessful();

        self::assertSame([], $this->found('07400 123456'));
        self::assertSame(['Ada Okafor'], $this->found('07400 999888'));
    }

    #[Test]
    public function aFreeOrganisationIsRefusedAndASearchIsNeitherInTheAddressNorRecorded(): void
    {
        $this->signIn($this->owner);
        $this->create(['clientName' => 'Ada Okafor', 'email' => 'ada@example.com']);
        $audited = $this->audited();

        $this->found('ada@example.com');
        self::assertSame($this->path() . '/search', $this->client->getRequest()->getRequestUri());
        self::assertSame($audited, $this->audited());

        $this->moveTo(Plan::Free);
        $body = $this->send('POST', $this->path() . '/search', ['search' => 'ada']);
        self::assertResponseStatusCodeSame(403);
        self::assertSame([ErrorCode::PlanRequired->type(), PlanFeature::Enquiries->value], [$body['type'], $body['feature']]);
    }

    /** @return list<string> the client names found, A to Z */
    private function found(string $typed, bool $mine = false): array
    {
        $body = $this->search($typed, $mine);
        $results = Type\dict(Type\string(), Type\vec(Type\shape(['clientName' => Type\string()], true)))->coerce($body['results']);
        $names = [];

        foreach ($results as $rows) {
            foreach ($rows as $row) {
                $names[] = $row['clientName'];
            }
        }

        return Vec\sort($names);
    }

    /** @return array<string, mixed> */
    private function search(string $typed, bool $mine = false): array
    {
        $body = $this->send('POST', $this->path() . '/search', ['search' => $typed, 'mine' => $mine]);
        self::assertResponseIsSuccessful(Json\encode($body));

        return $body;
    }

    private function moveTo(Plan $plan): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        $entityManager->flush();
    }

    private function registered(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function joined(string $address, string $name, SeededRole $as): User
    {
        $user = $this->registered($address, $name);
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
        $role = Type\instance_of(Role::class)->coerce($entityManager->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        $entityManager->flush();

        return $user;
    }

    private function membershipOf(User $user): Membership
    {
        return self::service(MembershipRepository::class)->findActive($user, $this->organisation->getId()) ?? self::fail('not a member');
    }

    /**
     * @param array<string, mixed> $fields
     *
     * @return array<string, mixed>
     */
    private function create(array $fields): array
    {
        $body = $this->send('POST', $this->path(), $fields);
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return $body;
    }

    private function audited(): int
    {
        return self::service(EntityManagerInterface::class)->getRepository(AuditEntry::class)->count([]);
    }

    private function path(): string
    {
        return Str\format('/api/orgs/%s/enquiries', $this->organisation->getId()->toRfc4122());
    }

    private function signIn(User $user): void
    {
        self::service(EntityManagerInterface::class)->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $uri, ?array $body = null): array
    {
        $this->client->request($method, $uri, server: ['CONTENT_TYPE' => 'application/json'], content: null === $body ? null : Json\encode($body));
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }
}
