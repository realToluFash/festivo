<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Guest\Nigeria\PeopleInNigeria;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\OwnOrganisations;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Enum\EventType;
use App\Tests\ApiTestCase;
use App\Tests\Double\RecordingLogger;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\Test;
use Psl\Str;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;

final class PeopleInNigeriaTest extends ApiTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private int $accounts = 0;

    #[Test]
    public function theStorysCaseCounts150AndAlertsThen149AndDoesNot(): void
    {
        $london = $this->organisation('London Weddings');
        $second = $this->organisation('Second Events');
        $gone = $this->organisation('Gone Events');
        $own = $this->organisation('Soirely Staff');
        $first = $this->event($london, 'First');
        $other = $this->event($london, 'Other');

        foreach (Vec\range(1, 146) as $n) {
            $this->guest($n <= 73 ? $first : $other, Str\format('+234803%07d', $n));
        }
        $this->guest($first, '+2348090000001');
        $this->guest($this->event($second, 'Shared'), '+2348090000001');
        $host = $this->guest($other, null);
        $companion = Guest::companionOf($host, 'Companion', 'companion', 1, null);
        $companion->setMobile('+2348090000002');
        self::em()->persist($companion);
        $this->guest($other, '+2348090000003')->remove(new DateTimeImmutable(), null);
        $this->guest($this->event($gone, 'Gone'), '+2348090000004');
        $erased = $this->guest($first, '+2348090000005');
        $this->guest($first, '+447700900001');
        $this->guest($this->event($own, 'Staff test'), '+2348090000006');
        self::em()->flush();
        $connection = self::service(Connection::class);
        $connection->executeStatement('UPDATE organisations SET deleted_at = NOW() WHERE id = :id', ['id' => $gone->getId()->toRfc4122()]);
        $connection->executeStatement('UPDATE guests SET erased_at = NOW(), link_token = NULL, check_in_code = NULL WHERE id = :id', ['id' => $erased->getId()->toRfc4122()]);

        [$count, $critical] = $this->tally(' ' . $own->getId()->toRfc4122() . ', ');

        self::assertSame(150, $count);
        self::assertSame(['People in Nigeria on guest lists are at 150; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).'], $critical);

        $connection->executeStatement("UPDATE guests SET mobile = '+447700900002' WHERE mobile = '+2348030000001'");

        [$count, $critical] = $this->tally($own->getId()->toRfc4122());

        self::assertSame(149, $count);
        self::assertSame([], $critical);
    }

    #[Test]
    public function withNoOwnOrganisationsListedEveryOrganisationCounts(): void
    {
        $this->guest($this->event($this->organisation('Soirely Staff'), 'Staff test'), '+2348090000006');
        self::em()->flush();

        self::assertSame([1, []], $this->tally(null));
        self::assertSame([1, []], $this->tally(''));
    }

    #[Test]
    public function theCommandPrintsTheCountAndWritesNothing(): void
    {
        $this->guest($this->event($this->organisation('London Weddings'), 'First'), '+2348030000001');
        self::em()->flush();
        $connection = self::service(Connection::class);
        $before = $connection->fetchAllAssociative('SELECT * FROM guests ORDER BY id');

        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:people-in-nigeria:count'));
        $tester->execute([]);

        self::assertSame(0, $tester->getStatusCode());
        self::assertSame('People in Nigeria on guest lists: 1.', Str\trim($tester->getDisplay()));
        self::assertSame($before, $connection->fetchAllAssociative('SELECT * FROM guests ORDER BY id'));
    }

    /** @return array{int, list<string>} the count, and the critical lines it logged */
    private function tally(?string $ownOrganisations): array
    {
        $logger = new RecordingLogger();
        $count = new PeopleInNigeria(self::service(Connection::class), $logger, new OwnOrganisations($ownOrganisations))->count();
        $critical = Vec\map(Vec\filter($logger->records, static fn (array $record): bool => 'critical' === $record['level']), static fn (array $record): string => $record['message']);

        return [$count, $critical];
    }

    private function organisation(string $name): Organisation
    {
        ++$this->accounts;
        $owner = self::service(UserRegistrar::class)->register(Str\format('owner%d@example.test', $this->accounts), 'Owner', self::PASSWORD)->user;
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'GB', 'Europe/London');
        self::em()->flush();

        return $organisation;
    }

    private function event(Organisation $organisation, string $name): Event
    {
        $event = new Event($organisation, $name, EventType::Wedding, new DateTimeImmutable('2027-06-05 14:00:00'), new DateTimeImmutable('2027-06-05 23:00:00'), 'GBP');
        self::em()->persist($event);

        return $event;
    }

    private function guest(Event $event, ?string $mobile): Guest
    {
        $guest = Guest::listed($event, 'Guest', 'guest', null, $mobile, null, InvitationLinks::token(), InvitationLinks::token());
        self::em()->persist($guest);

        return $guest;
    }
}
