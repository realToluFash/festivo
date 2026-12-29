<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;

final class TermsAcceptanceBackfillTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string MIGRATION = 'DoctrineMigrations\Version20261212170000';

    private const string ACCEPTED_AT = '2026-12-01 10:00:00';

    #[Test]
    public function anAcceptanceMadeBeforeTakesItsWhoTheDayItShips(): void
    {
        $byEmail = $this->founder('email@ire.events');
        $byPhone = $this->founder('phone@ire.events');
        $gone = $this->founder('gone@ire.events');
        $never = $this->founder('never@ire.events');
        $organisations = [];

        foreach (['email' => $byEmail, 'phone' => $byPhone, 'gone' => $gone, 'never' => $never] as $case => $owner) {
            $organisations[$case] = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        }

        self::em()->flush();
        $this->undo();
        $this->accept($organisations['email'], $byEmail);
        $this->accept($organisations['phone'], $byPhone);
        $this->accept($organisations['gone'], null);

        foreach ([$byEmail, $byPhone] as $owner) {
            $this->execute(
                'INSERT INTO phone_numbers (id, user_id, number, is_primary, created_at, updated_at) VALUES (gen_random_uuid(), :user, :number, true, NOW(), NOW())',
                ['user' => $owner->getId()->toRfc4122(), 'number' => $owner === $byPhone ? '+2348031234567' : '+2348039876543'],
            );
        }

        $this->execute('DELETE FROM email_addresses WHERE user_id = :user', ['user' => $byPhone->getId()->toRfc4122()]);

        $this->migrate();

        $today = Type\string()->coerce(self::em()->getConnection()->fetchOne("SELECT (NOW() AT TIME ZONE 'UTC')::date::text"));
        self::assertSame([self::ACCEPTED_AT, '2026-11-20', $byEmail->getId()->toRfc4122(), 'Folake', 'email@ire.events', null, $today], $this->recordOf($organisations['email']));
        self::assertSame([self::ACCEPTED_AT, '2026-11-20', $byPhone->getId()->toRfc4122(), 'Folake', null, '+2348031234567', $today], $this->recordOf($organisations['phone']));
        self::assertSame([self::ACCEPTED_AT, '2026-11-20', null, null, null, null, null], $this->recordOf($organisations['gone']));
        self::assertNull($this->recordOf($organisations['never']));
    }

    private function founder(string $address): User
    {
        return self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
    }

    private function undo(): void
    {
        $this->execute('DROP TABLE terms_acceptances');
        $this->execute('ALTER TABLE organisations ADD terms_accepted_by_id UUID DEFAULT NULL, ADD terms_accepted_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL, ADD terms_accepted DATE DEFAULT NULL');
        $this->execute('ALTER TABLE organisations ADD CONSTRAINT FK_D7E459ACABE9F7E7 FOREIGN KEY (terms_accepted_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->execute('CREATE INDEX IDX_D7E459ACABE9F7E7 ON organisations (terms_accepted_by_id)');
    }

    private function accept(Organisation $organisation, ?User $by): void
    {
        $this->execute(
            "UPDATE organisations SET terms_accepted_by_id = :by, terms_accepted_at = :at, terms_accepted = '2026-11-20' WHERE id = :id",
            ['by' => $by?->getId()->toRfc4122(), 'at' => self::ACCEPTED_AT, 'id' => $organisation->getId()->toRfc4122()],
        );
    }

    /** @param array<string, ?string> $parameters */
    private function execute(string $sql, array $parameters = []): void
    {
        self::em()->getConnection()->executeStatement($sql, $parameters);
    }

    /** @return ?list<?string> */
    private function recordOf(Organisation $organisation): ?array
    {
        $row = self::em()->getConnection()->fetchNumeric(
            'SELECT accepted_at, effective_on, account_id, name, email_address, phone_number, taken_at::date::text FROM terms_acceptances WHERE organisation_id = :id',
            ['id' => $organisation->getId()->toRfc4122()],
        );

        return false === $row ? null : Type\vec(Type\nullable(Type\string()))->coerce($row);
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            $this->execute($query->getStatement());
        }

        self::em()->clear();
    }
}
