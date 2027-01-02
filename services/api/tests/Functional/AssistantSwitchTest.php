<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\Assistant\AssistantSwitch;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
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
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class AssistantSwitchTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NOW = '2026-12-10T13:20:00+00:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('folake@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
    }

    #[Test]
    public function anOrganisationThatNeverChoseReadsAsOn(): void
    {
        self::assertSame(['on' => true, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'GET'));
        self::assertTrue(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
    }

    #[Test]
    public function anOwnerTurnsItOffAndOnAndEachChangeIsAuditedWithWhoAndWhen(): void
    {
        self::assertSame(['on' => false, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'PUT', ['on' => false]));
        self::assertFalse(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
        self::assertSame(['on' => false, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'GET'), 'a reload shows what was saved');

        self::assertSame(['on' => true, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'PUT', ['on' => true]));

        $entries = $this->entries();
        self::assertSame([AssistantSwitch::TURNED_OFF, AssistantSwitch::TURNED_ON], Vec\map($entries, static fn (AuditEntry $entry): string => $entry->getAction()));
        self::assertSame(['assistant' => [true, false]], $entries[0]->getChanges());
        self::assertSame(['assistant' => [false, true]], $entries[1]->getChanges());
        foreach ($entries as $entry) {
            self::assertEquals($this->owner->getId(), $entry->getActorId());
            self::assertEquals(new DateTimeImmutable(self::NOW), $entry->getOccurredAt());
        }
    }

    #[Test]
    public function thePositionItAlreadyHasChangesNothingAndAuditsNothing(): void
    {
        $this->as($this->owner, 'PUT', ['on' => true]);

        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->entries());
    }

    #[Test]
    public function anAdminReadsItAndIsRefusedOwnerRequiredWithNothingChanged(): void
    {
        $admin = $this->member('julien@ire.events', SeededRole::Admin);

        self::assertSame(['on' => true, 'ownerChanges' => false, 'notOfferedIn' => null], $this->as($admin, 'GET'));

        $this->as($admin, 'PUT', ['on' => false]);
        self::assertSame(403, $this->statusCode());
        self::assertSame('owner_required', $this->code());
        self::assertTrue(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
        self::assertSame([], $this->entries());
    }

    #[Test]
    public function aMemberIsRefusedOwnerRequiredWithNothingChanged(): void
    {
        $this->as($this->owner, 'PUT', ['on' => false]);
        $member = $this->member('ana@ire.events', SeededRole::Member);

        $this->as($member, 'PUT', ['on' => true]);
        self::assertSame(403, $this->statusCode());
        self::assertSame('owner_required', $this->code());
        self::assertFalse(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
        self::assertCount(1, $this->entries());
    }

    #[Test]
    public function someoneOutsideTheOrganisationFindsNothing(): void
    {
        $stranger = $this->account('stranger@example.com');

        $this->as($stranger, 'PUT', ['on' => false]);
        self::assertSame(404, $this->statusCode());
        self::assertTrue(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
    }

    /** sc-159250: where Anthropic does not serve the organisation's country, every member reads which country; the saved switch is kept as it was. */
    #[Test]
    public function anOrganisationInACountryNotServedReadsItsCountryForOwnerAndAdminAlike(): void
    {
        $admin = $this->member('julien@ire.events', SeededRole::Admin);
        $this->moveTo('CN');

        self::assertSame(['on' => true, 'ownerChanges' => true, 'notOfferedIn' => 'CN'], $this->as($this->owner, 'GET'));
        self::assertSame(['on' => true, 'ownerChanges' => false, 'notOfferedIn' => 'CN'], $this->as($admin, 'GET'));

        $this->moveTo('XK');
        self::assertSame('XK', $this->as($this->owner, 'GET')['notOfferedIn'], 'a code the list has never seen is not served');
    }

    /** sc-159250: the country never touches the owner's choice, nor audits it; served again, the organisation has the switch as its owner left it. */
    #[Test]
    public function aCountryChangeKeepsTheOwnersChoiceAndAuditsNothing(): void
    {
        $this->as($this->owner, 'PUT', ['on' => false]);

        $this->moveTo('CN');
        self::assertSame(['on' => false, 'ownerChanges' => true, 'notOfferedIn' => 'CN'], $this->as($this->owner, 'GET'));

        $this->moveTo('GB');
        self::assertSame(['on' => false, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'GET'));
        self::assertFalse(self::service(AssistantSwitch::class)->isOn($this->organisation->getId()));
        self::assertSame([AssistantSwitch::TURNED_OFF], Vec\map($this->entries(), static fn (AuditEntry $entry): string => $entry->getAction()));

        $this->as($this->owner, 'PUT', ['on' => true]);
        $this->moveTo('HK');
        $this->moveTo('UA');
        self::assertSame(['on' => true, 'ownerChanges' => true, 'notOfferedIn' => null], $this->as($this->owner, 'GET'));
        self::assertCount(2, $this->entries());
    }

    private function moveTo(string $countryCode): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $organisation->setCountryCode($countryCode);
        self::em()->flush();
    }

    /** @return list<AuditEntry> oldest first */
    private function entries(): array
    {
        self::em()->clear();

        return Vec\values(self::em()->getRepository(AuditEntry::class)->findBy(
            ['action' => [AssistantSwitch::TURNED_ON, AssistantSwitch::TURNED_OFF], 'subjectId' => $this->organisation->getId()],
            ['occurredAt' => 'ASC', 'id' => 'ASC'],
        ));
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person at ' . $address, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $seeded): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, mixed $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/assistant', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function code(): ?string
    {
        $raw = (string) $this->client->getResponse()->getContent();
        $type = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw))['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
