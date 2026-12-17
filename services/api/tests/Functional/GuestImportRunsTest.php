<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Guest\Import\GuestImporter;
use App\Domain\Guest\Import\GuestImportRuns;
use App\Domain\Organisation\AuditLog\AuditEntryView;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\SubscriptionStatus;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

final class GuestImportRunsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-12-01T13:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)
            ->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)
            ->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)
            ->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->event('2030-11-14T16:00');
    }

    #[Test]
    public function aReverseRemovesTheRunsOwnGuestsWithTheirCompanionsAndLeavesOtherRunsAndGuestsAddedByHand(): void
    {
        $this->add('Kemi Olatunji');
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀', 'companions' => 1], ['row' => 3, 'fullName' => 'Tomás Núñez']], 'First.xlsx');
        $this->import([['row' => 2, 'fullName' => 'Lucas Moreau']], 'Second.csv');
        $run = $this->runOf('First.xlsx');
        self::assertSame(['created' => 2, 'left' => 2, 'arrived' => 0, 'reversal' => null], self::pick($run, ['created', 'left', 'arrived', 'reversal']));

        $body = $this->as('POST', $this->reversal($run));

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(['removed' => 2, 'kept' => 0], self::pick($body, ['removed', 'kept']));
        self::assertSame(['Kemi Olatunji', 'Lucas Moreau'], $this->names());
        self::assertSame(2, $this->people());
        $reversal = Type\shape(['by' => Type\nullable(Type\string()), 'removed' => Type\int(), 'kept' => Type\int()], true)->coerce($this->runOf('First.xlsx')['reversal'] ?? null);
        self::assertSame(['by' => 'Funmi Adeyemi', 'removed' => 2, 'kept' => 0], self::pick($reversal, ['by', 'removed', 'kept']));
        self::assertNull($this->runOf('Second.csv')['reversal'] ?? null);
    }

    #[Test]
    public function aPastedRunCarriesItsSourceAndCanBeReversedWithoutTouchingFileRuns(): void
    {
        $this->import([['row' => 2, 'fullName' => 'From a spreadsheet']], 'Guests.csv');
        $body = $this->as('POST', $this->guests() . '/import', [
            'source' => 'pasted',
            'read' => 1,
            'rows' => [['row' => 1, 'fullName' => 'Ada Okonkwo', 'email' => 'ada@example.com', 'companions' => 1]],
        ], key: Uuid::v4()->toRfc4122());
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        $runs = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', $this->guests() . '/imports')['runs'] ?? null);
        $run = Iter\search($runs, static fn (array $run): bool => 'pasted' === ($run['source'] ?? null)) ?? self::fail('no pasted run');
        self::assertSame(['file' => null, 'read' => 1, 'created' => 1], self::pick($run, ['file', 'read', 'created']));
        self::assertSame('spreadsheet', $this->runOf('Guests.csv')['source'] ?? null);

        $changes = self::service(Connection::class)->fetchFirstColumn(<<<'SQL'
            SELECT changes::text
            FROM audit_entries
            WHERE event_id = :event AND action IN ('guest.added', 'guests.imported')
              AND changes::jsonb->'source'->>1 = 'pasted'
            SQL, ['event' => $this->eventId]);
        self::assertCount(3, $changes);
        foreach ($changes as $change) {
            $encoded = Type\string()->coerce($change);
            self::assertStringNotContainsString('Ada Okonkwo', $encoded);
            self::assertStringNotContainsString('ada@example.com', $encoded);
        }

        $pasted = Iter\search(
            self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestImporter::IMPORTED]),
            static fn (AuditEntry $entry): bool => 'pasted' === ($entry->getChanges()['source'][1] ?? null),
        ) ?? self::fail('no pasted import audit entry');
        $shown = self::service(AuditEntryView::class)->shown($this->owner, 'en', $pasted);
        self::assertSame('Imported guests from a pasted list', $shown[0]['what']);

        $this->as('POST', $this->reversal($run));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['From a spreadsheet'], $this->names());
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function guestsTheRunUpdatedKeepTheUpdate(): void
    {
        $kemi = $this->add('Kemi Olatunji');
        $this->import([['row' => 2, 'fullName' => 'Kemi Olatunji', 'email' => 'kemi@example.com', 'update' => $kemi], ['row' => 3, 'fullName' => 'Tomás Núñez']], 'Mixed.xlsx');
        $run = $this->runOf('Mixed.xlsx');
        self::assertSame(['created' => 1, 'updated' => 1], self::pick($run, ['created', 'updated']));

        $this->as('POST', $this->reversal($run));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['Kemi Olatunji'], $this->names());
        self::assertSame('kemi@example.com', self::service(Connection::class)->fetchOne('SELECT email FROM guests WHERE id = :id', ['id' => $kemi]));
    }

    #[Test]
    public function guestsFromTheRunWhoHaveArrivedStayAndAreCounted(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀'], ['row' => 3, 'fullName' => 'Tomás Núñez'], ['row' => 4, 'fullName' => 'Lucas Moreau', 'companions' => 1]], 'Arrivals.xlsx');
        $this->arrive('Ìrè Adébáyọ̀');
        $this->arriveCompanionOf('Lucas Moreau');
        $run = $this->runOf('Arrivals.xlsx');
        self::assertSame(['left' => 1, 'arrived' => 2], self::pick($run, ['left', 'arrived']));

        $body = $this->as('POST', $this->reversal($run));

        self::assertSame(['removed' => 1, 'kept' => 2], self::pick($body, ['removed', 'kept']), Json\encode($body));
        self::assertSame(['Lucas Moreau', 'Ìrè Adébáyọ̀'], $this->names());
        self::assertSame(2, Type\shape(['kept' => Type\int()], true)->coerce($this->runOf('Arrivals.xlsx')['reversal'] ?? null)['kept']);
    }

    #[Test]
    public function aGuestRemovedByHandIsNotCountedAndUndoDoesNotBringThemBack(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀'], ['row' => 3, 'fullName' => 'Tomás Núñez']], 'Hand.xlsx');
        $this->as('DELETE', $this->guests() . '/' . $this->idOf('Tomás Núñez'));
        self::assertSame(204, $this->statusCode());
        self::assertSame(1, $this->runOf('Hand.xlsx')['left'] ?? null);

        $body = $this->as('POST', $this->reversal($this->runOf('Hand.xlsx')));
        self::assertSame(1, $body['removed'] ?? null, Json\encode($body));
        $this->as('DELETE', $this->reversal($this->runOf('Hand.xlsx')));

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->last()['restored'] ?? null);
        self::assertSame(['Ìrè Adébáyọ̀'], $this->names());
    }

    #[Test]
    public function undoBringsEveryRemovedGuestBackAndTheRunReadsAsBeforeWithTheSameDeadline(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀', 'companions' => 2]], 'Undo.xlsx');
        $before = $this->runOf('Undo.xlsx');
        $this->as('POST', $this->reversal($before));
        self::assertSame(0, $this->people());

        $body = $this->as('DELETE', $this->reversal($before));

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(3, $this->people());
        self::assertSame($before, $this->runOf('Undo.xlsx'));
        self::assertSame(
            [GuestImportRuns::REVERSED, GuestImportRuns::REVERSE_UNDONE],
            Vec\map(
                self::em()->getRepository(AuditEntry::class)->findBy(['action' => [GuestImportRuns::REVERSED, GuestImportRuns::REVERSE_UNDONE]], ['occurredAt' => 'ASC', 'id' => 'ASC']),
                static fn (AuditEntry $entry): string => $entry->getAction(),
            ),
        );
        $reversed = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => GuestImportRuns::REVERSED]) ?? self::fail('no entry');
        self::assertSame(['removed' => [null, 1], 'kept' => [null, 0]], self::pick($reversed->getChanges(), ['removed', 'kept']));
    }

    #[Test]
    public function aRunCanBeReversedUntilThirtyDaysToTheMinuteAfterItRan(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'Month.xlsx');
        $run = $this->runOf('Month.xlsx');
        self::assertSame(['reversibleUntil' => '2026-12-31T13:20:00+00:00', 'untilStart' => false], self::pick($run, ['reversibleUntil', 'untilStart']));

        self::mockTime(new DateTimeImmutable('2026-12-31T13:20:00+00:00'));
        $this->as('POST', $this->reversal($run));

        $this->refusedAs(ErrorCode::ImportNotReversible);
        self::assertSame(1, $this->people());

        self::mockTime(new DateTimeImmutable('2026-12-31T13:19:00+00:00'));
        $this->as('POST', $this->reversal($run));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aRunCannotBeReversedOnceTheEventHasStarted(): void
    {
        $this->eventId = $this->event('2026-12-10T16:00');
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'Soon.xlsx');
        $run = $this->runOf('Soon.xlsx');
        self::assertSame(['reversibleUntil' => '2026-12-10T15:00:00+00:00', 'untilStart' => true], self::pick($run, ['reversibleUntil', 'untilStart']));

        self::mockTime(new DateTimeImmutable('2026-12-10T15:00:00+00:00'));
        $this->as('POST', $this->reversal($run));

        $this->refusedAs(ErrorCode::ImportNotReversible);
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function aRunWithNothingLeftToRemoveIsRefused(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀'], ['row' => 3, 'fullName' => 'Tomás Núñez']], 'Empty.xlsx');
        $this->arrive('Ìrè Adébáyọ̀');
        $this->as('DELETE', $this->guests() . '/' . $this->idOf('Tomás Núñez'));
        $run = $this->runOf('Empty.xlsx');
        self::assertSame(['left' => 0, 'arrived' => 1], self::pick($run, ['left', 'arrived']));

        $this->as('POST', $this->reversal($run));

        $this->refusedAs(ErrorCode::ImportNotReversible);
        self::assertSame(['Ìrè Adébáyọ̀'], $this->names());
    }

    #[Test]
    public function aSecondReverseOfTheSameRunIsRefused(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'Twice.xlsx');
        $run = $this->runOf('Twice.xlsx');
        $this->as('POST', $this->reversal($run));

        $this->as('POST', $this->reversal($run));

        $this->refusedAs(ErrorCode::ImportReversed);
        self::assertCount(1, self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestImportRuns::REVERSED]));
    }

    #[Test]
    public function aRunOfAnotherEventIsNotFound(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'Theirs.xlsx');
        $run = $this->runOf('Theirs.xlsx');
        $this->eventId = $this->event('2030-11-14T16:00');

        $this->as('POST', $this->reversal($run));

        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function withoutGuestsManageTheListAndTheReverseAreRefused(): void
    {
        $viewer = self::service(UserRegistrar::class)->register('viewer@ire.events', 'Viewer', self::PASSWORD)->user;
        self::onboard($viewer, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()
            ->getRepository(Role::class)
            ->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]));
        self::em()->persist(new Membership($this->organisation, $viewer, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($viewer, $this->eventId, EventRole::CanView);
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'Viewer.xlsx');
        $run = $this->runOf('Viewer.xlsx');

        $this->as('GET', $this->guests() . '/imports', user: $viewer);
        self::assertSame(403, $this->statusCode());
        $this->as('POST', $this->reversal($run), user: $viewer);
        self::assertSame(403, $this->statusCode());
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function aReverseAndItsUndoWorkWhileTheOrganisationIsReadOnly(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Ìrè Adébáyọ̀']], 'ReadOnly.xlsx');
        $run = $this->runOf('ReadOnly.xlsx');
        self::service(SubscriptionRepository::class)
            ->findCurrentOf($this->organisation->getId())
            ->changeStatus(SubscriptionStatus::ReadOnly, new DateTimeImmutable());
        self::em()->flush();

        $this->as('POST', $this->reversal($run));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('DELETE', $this->reversal($run));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->people());
    }

    /** @param list<array<string, mixed>> $rows */
    private function import(array $rows, string $file): void
    {
        $body = $this->as('POST', $this->guests() . '/import', ['rows' => $rows, 'file' => $file, 'read' => Iter\count($rows)], key: Uuid::v4()->toRfc4122());
        self::assertSame(201, $this->statusCode(), Json\encode($body));
    }

    /** @return array<string, mixed> */
    private function runOf(string $file): array
    {
        $runs = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', $this->guests() . '/imports')['runs'] ?? null);
        self::assertSame(200, $this->statusCode());

        return Iter\search($runs, static fn (array $run): bool => $file === $run['file']) ?? self::fail('no run of ' . $file);
    }

    /** @param array<string, mixed> $run */
    private function reversal(array $run): string
    {
        return $this->guests() . '/imports/' . Type\string()->coerce($run['id'] ?? null) . '/reversal';
    }

    private function refusedAs(ErrorCode $code): void
    {
        self::assertSame(409, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($code->type(), $this->last()['type'] ?? null);
    }

    private function add(string $name): string
    {
        $body = $this->as('POST', $this->guests(), ['fullName' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function idOf(string $name): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM guests WHERE event_id = :event AND full_name = :name', ['event' => $this->eventId, 'name' => $name]));
    }

    private function arrive(string $name): void
    {
        self::service(Connection::class)->executeStatement('UPDATE guests SET arrived_at = NOW() WHERE id = :id', ['id' => $this->idOf($name)]);
    }

    private function arriveCompanionOf(string $name): void
    {
        self::service(Connection::class)->executeStatement('UPDATE guests SET arrived_at = NOW() WHERE host_id = :id', ['id' => $this->idOf($name)]);
    }

    /** @return list<string> hosts on the list */
    private function names(): array
    {
        return Vec\sort(Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT full_name FROM guests WHERE event_id = :event AND host_id IS NULL AND removed_at IS NULL', ['event' => $this->eventId])));
    }

    private function people(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :event AND removed_at IS NULL', ['event' => $this->eventId]));
    }

    private function event(string $startsAt): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => "Amara & Tobi's wedding",
            'type' => 'wedding',
            'startsAt' => $startsAt,
            'endsAt' => '2030-11-15T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        $event = Type\shape(['id' => Type\string(), 'organisationCountry' => Type\string()], true)->coerce($body['event'] ?? null);
        self::assertSame('NG', $event['organisationCountry']);

        return $event['id'];
    }

    private function guests(): string
    {
        return '/api/events/' . $this->eventId . '/guests';
    }

    /**
     * @param array<array-key, mixed> $from
     * @param list<string>            $keys
     *
     * @return array<array-key, mixed>
     */
    private static function pick(array $from, array $keys): array
    {
        return Dict\select_keys($from, $keys);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?User $user = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, ($user ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request(
            $method,
            $path,
            server: [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_ACCEPT_LANGUAGE' => 'en',
                'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]),
            content: null === $body ? null : Json\encode($body),
        );

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
