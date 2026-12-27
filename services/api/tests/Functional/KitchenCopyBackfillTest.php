<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\KitchenCopy;
use App\Enum\EventType;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

final class KitchenCopyBackfillTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string MIGRATION = 'DoctrineMigrations\Version20261212200000';

    #[Test]
    public function aCompanionRemovedBeforeThisShippedLeavesTheCopiesAndTheCountsStay(): void
    {
        $owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Folake', self::PASSWORD)->user;
        $organisation = self::service(OrganisationFounder::class)->found($owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        $event = new Event($organisation, 'Owambe', EventType::Wedding, new DateTimeImmutable('2030-11-14T15:00:00Z'), new DateTimeImmutable('2030-11-15T01:00:00Z'), 'NGN');
        $adaeze = Guest::listed($event, 'Adaeze', 'adaeze', null, null, $owner, 'link-token', 'check-in');
        $obi = Guest::companionOf($adaeze, 'Obi', 'obi', 1, $owner);
        $nneka = Guest::companionOf($adaeze, 'Nneka', 'nneka', 2, $owner);
        $people = [$adaeze, $obi, $nneka];
        $named = Vec\map($people, static fn (Guest $one): array => ['id' => $one->getId()->toRfc4122(), 'name' => $one->getFullName(), 'allergens' => ['sesame']]);
        $unnamed = Vec\map($people, static fn (Guest $one): array => ['id' => $one->getId()->toRfc4122(), 'allergens' => ['sesame']]);
        $line = static fn (?Guest $one): array => ['kind' => 'allergyGone', 'code' => 'sesame', 'guest' => $one?->getId()->toRfc4122(), 'who' => $one?->getFullName(), 'count' => 1];
        $counts = ['coming' => 3, 'allergyCounts' => [['code' => 'sesame', 'count' => 3]]];
        $changes = static fn (?Guest $second): array => ['since' => '2026-12-01T10:00:00+01:00', 'lines' => [$line($nneka), $line($second), $line(null)]];
        $at = new DateTimeImmutable('2026-12-02T09:00:00Z');
        $withNames = new KitchenCopy($event, $at, $owner, true, [...$counts, 'allergic' => $named, 'changes' => $changes($obi)]);
        $withoutNames = new KitchenCopy($event, $at, $owner, false, [...$counts, 'allergic' => null, 'people' => $unnamed]);

        foreach ([$event, ...$people, $withNames, $withoutNames] as $row) {
            self::em()->persist($row);
        }

        self::em()->flush();
        self::em()->getConnection()->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $obi->getId()->toRfc4122()]);

        $this->migrate();

        self::assertEquals([...$counts, 'allergic' => [$named[0], $named[2]], 'changes' => $changes(null)], $this->sheetOf($withNames));
        self::assertEquals([...$counts, 'allergic' => null, 'people' => [$unnamed[0], $unnamed[2]]], $this->sheetOf($withoutNames));
    }

    private function sheetOf(KitchenCopy $copy): mixed
    {
        return Json\decode(Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT sheet::text FROM kitchen_copies WHERE id = :id', ['id' => $copy->getId()->toRfc4122()])));
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::em()->getConnection()->executeStatement($query->getStatement());
        }

        self::em()->clear();
    }
}
