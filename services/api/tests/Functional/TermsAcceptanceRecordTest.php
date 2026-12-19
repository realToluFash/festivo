<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\Pruner;
use App\Deletion\Restorer;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Terms\TermsAcceptanceRecorder;
use App\Domain\Organisation\Terms\TermsInForce;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\User;
use App\Enum\DeletedKind;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-154600: who accepted the Terms for an organisation outlives their account, and the organisation. */
final class TermsAcceptanceRecordTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string EFFECTIVE_ON = '2026-10-01';

    private const string ACCEPTED_AT = '2026-10-17 13:20:00';

    private const string PURGED_AT = '2026-11-17 03:30:00';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::ACCEPTED_AT));
        self::getContainer()->set(TermsInForce::class, new TermsInForce(self::EFFECTIVE_ON));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = $this->found('Ìrè Events');
    }

    #[Test]
    public function itIsFoundByTheEmailAddressAsItWasTaken(): void
    {
        self::assertSame($this->live(), $this->recordWhere('email_address', 'folake@ire.events'));
    }

    #[Test]
    public function anAccountWithNoEmailAddressIsFoundByItsPhoneNumber(): void
    {
        $caller = new User('Bisi Adeyemi');
        new PhoneNumber($caller, '+2348031234567', true, 'NG');
        $organisation = new Organisation('By Phone', 'NG', 'NGN', 'Africa/Lagos', 'office@example.com', 'en');

        $recorder = self::service(TermsAcceptanceRecorder::class);
        $recorder->record($organisation, $caller, $caller->getName(), $recorder->accepted(self::EFFECTIVE_ON) ?? self::fail('no Terms in force'));
        self::em()->flush();

        $record = $this->recordWhere('phone_number', '+2348031234567');
        self::assertSame([$organisation->getId()->toRfc4122(), 'Bisi Adeyemi', null], [$record['organisation_id'] ?? null, $record['name'] ?? null, $record['email_address'] ?? null]);
    }

    #[Test]
    public function laterChangesToTheAccountChangeNothingInIt(): void
    {
        $this->as('PUT', '/api/auth/name', ['name' => 'Folake Bello']);
        self::assertResponseIsSuccessful();
        self::em()->getConnection()->executeStatement("UPDATE email_addresses SET address = 'new@ire.events' WHERE user_id = :user", ['user' => $this->owner->getId()->toRfc4122()]);

        self::assertSame($this->live(), $this->record());
        self::assertSame(['id' => $this->owner->getId()->toRfc4122(), 'name' => 'Folake Adeyemi'], $this->listed()['by'] ?? null);
    }

    #[Test]
    public function anOwnerIsGivenNeitherTheAddressNorWhenItWasTaken(): void
    {
        self::assertSame(
            ['by' => ['id' => $this->owner->getId()->toRfc4122(), 'name' => 'Folake Adeyemi'], 'at' => '2026-10-17T13:20:00Z', 'effectiveOn' => self::EFFECTIVE_ON],
            $this->listed(),
        );
    }

    #[Test]
    public function deletingTheAccountLeavesItWhole(): void
    {
        self::em()->getConnection()->executeStatement('DELETE FROM users WHERE id = :id', ['id' => $this->owner->getId()->toRfc4122()]);

        self::assertSame($this->live(), $this->record());
    }

    #[Test]
    public function anOrganisationRestoredKeepsItUnchanged(): void
    {
        $this->deleteOrganisation($this->organisation);
        self::mockTime(new DateTimeImmutable('2026-11-10 03:30:00'));
        self::service(Pruner::class)->prune();
        self::service(Restorer::class)->restore(DeletedKind::Organisation, $this->organisation->getId(), 'Adaeze from support');

        self::assertSame($this->live(), $this->record());
    }

    #[Test]
    public function thePurgeKeepsItWithTheOrganisationsNameAndTheDate(): void
    {
        $this->purge();

        self::assertNull(self::em()->getConnection()->fetchOne('SELECT id FROM organisations WHERE id = :id', ['id' => $this->organisation->getId()->toRfc4122()]) ?: null);
        self::assertSame([...$this->live(), 'organisation_name' => 'Ìrè Events', 'purged_at' => self::PURGED_AT], $this->record());
    }

    #[Test]
    public function anOrganisationThatRecordedNoneKeepsNothingWhenPurged(): void
    {
        $unrecorded = $this->found('No Terms');
        self::em()->getConnection()->executeStatement('DELETE FROM terms_acceptances WHERE organisation_id = :id', ['id' => $unrecorded->getId()->toRfc4122()]);
        $this->deleteOrganisation($unrecorded);
        self::mockTime(new DateTimeImmutable(self::PURGED_AT));

        self::assertSame(1, self::service(Pruner::class)->prune());
        self::assertNull($this->recordWhere('organisation_id', $unrecorded->getId()->toRfc4122()));
        self::assertSame($this->live(), $this->record(), "another organisation's is left as it was");
    }

    #[Test]
    public function aDayShortOfSixYearsAfterThePurgeItIsStillThere(): void
    {
        $this->purge();
        self::mockTime(new DateTimeImmutable('2032-11-16 03:30:00'));
        self::service(Pruner::class)->prune();

        self::assertNotNull($this->record());
    }

    #[Test]
    public function sixYearsAfterThePurgeItIsGone(): void
    {
        $this->purge();
        self::mockTime(new DateTimeImmutable('2032-11-17 03:30:00'));
        self::service(Pruner::class)->prune();

        self::assertNull($this->record());
    }

    #[Test]
    #[TestWith(['2030-03-01 03:30:00', '2036-02-29 03:30:00', '2036-03-01 03:30:00'], 'a run on 29 February')]
    #[TestWith(['2028-02-29 03:30:00', '2034-02-28 03:30:00', '2034-03-01 03:30:00'], 'a purge on 29 February')]
    public function aLeapDayNeverRemovesItEarly(string $purgedAt, string $dayBefore, string $due): void
    {
        $this->purge($purgedAt);

        self::mockTime(new DateTimeImmutable($dayBefore));
        self::service(Pruner::class)->prune();
        self::assertNotNull($this->record());

        self::mockTime(new DateTimeImmutable($due));
        self::service(Pruner::class)->prune();
        self::assertNull($this->record());
    }

    #[Test]
    public function anOrganisationStillInUseKeepsItPastSixYears(): void
    {
        self::mockTime(new DateTimeImmutable('2040-01-01 03:30:00'));
        self::service(Pruner::class)->prune();

        self::assertSame($this->live(), $this->record());
    }

    /** @return array<string, ?string> */
    private function live(): array
    {
        return [
            'organisation_id' => $this->organisation->getId()->toRfc4122(),
            'accepted_at' => self::ACCEPTED_AT,
            'effective_on' => self::EFFECTIVE_ON,
            'account_id' => $this->owner->getId()->toRfc4122(),
            'name' => 'Folake Adeyemi',
            'email_address' => 'folake@ire.events',
            'phone_number' => null,
            'taken_at' => self::ACCEPTED_AT,
            'organisation_name' => null,
            'purged_at' => null,
        ];
    }

    private function purge(string $at = self::PURGED_AT): void
    {
        $this->deleteOrganisation($this->organisation);
        self::mockTime(new DateTimeImmutable($at));
        self::assertSame(1, self::service(Pruner::class)->prune());
    }

    private function deleteOrganisation(Organisation $organisation): void
    {
        $this->as('DELETE', '/api/orgs/' . $organisation->getId()->toRfc4122(), ['name' => $organisation->getName()]);
        self::assertResponseIsSuccessful();
    }

    private function found(string $name): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($this->owner, $name, 'NG', 'Africa/Lagos', self::EFFECTIVE_ON);
        self::em()->flush();

        return $organisation;
    }

    /** @return ?array<string, ?string> */
    private function record(): ?array
    {
        return $this->recordWhere('organisation_id', $this->organisation->getId()->toRfc4122());
    }

    /**
     * @param 'email_address'|'organisation_id'|'phone_number' $column
     *
     * @return ?array<string, ?string>
     */
    private function recordWhere(string $column, string $value): ?array
    {
        $row = self::em()->getConnection()->fetchAssociative(
            'SELECT organisation_id, accepted_at, effective_on, account_id, name, email_address, phone_number, taken_at, organisation_name, purged_at FROM terms_acceptances WHERE ' . $column . ' = :value',
            ['value' => $value],
        );

        return false === $row ? null : Type\dict(Type\string(), Type\nullable(Type\string()))->coerce($row);
    }

    /** @return array<string, mixed> */
    private function listed(): array
    {
        $organisations = Type\shape(['organisations' => Type\vec(Type\shape(['termsAcceptance' => Type\dict(Type\string(), Type\mixed())], true))], true)
            ->coerce($this->as('GET', '/api/orgs'))['organisations'];

        return $organisations[0]['termsAcceptance'] ?? self::fail('not listed');
    }

    /**
     * @param ?array<string, string> $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->owner),
        ], content: null === $body ? null : Json\encode($body));

        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }
}
