<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\HardLimits;
use App\Domain\Guest\GuestAdder;
use App\Domain\Guest\Import\GuestImporter;
use App\Domain\Guest\Import\GuestImportRules;
use App\Domain\Guest\Import\GuestImports;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\RealtimeTopic;
use App\Enum\SeededRole;
use App\Enum\SubscriptionStatus;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\HeldAtFlushListener;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Double\ScriptedHardLimits;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\ORM\Events;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use LogicException;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class GuestImportTest extends ApiTestCase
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
        $this->eventId = $this->event();
    }

    #[Test]
    public function everyRowIsCreatedNotYetInvitedWithItsCompanionsNeedsAndGroupAndOneAuditEntryHoldsTheCounts(): void
    {
        $this->as('POST', $this->guests(), ['fullName' => 'Kemi Olatunji', 'group' => ['name' => 'Family']]);
        self::assertSame(201, $this->statusCode());

        $body = $this->import([
            [
                'row' => 2,
                'fullName' => 'Ìrè Adébáyọ̀',
                'email' => 'ire@example.com',
                'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567'],
                'companions' => 2,
                'needs' => ['allergies' => ['tree_nuts'], 'diet' => ['vegan'], 'note' => 'Near the door'],
                'group' => ['name' => 'family'],
            ],
            ['row' => 5, 'fullName' => 'Tomás Núñez', 'group' => ['name' => 'Work']],
            ['row' => 9, 'fullName' => 'Lucas Moreau'],
        ], ['fixed' => 4, 'skipped' => 1, 'dropped' => 2, 'kept' => 0]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertCount(3, Type\vec(Type\string())->coerce($body['created'] ?? null));
        self::assertSame(0, $body['updated'] ?? null);
        $list = $this->as('GET', $this->guests());
        self::assertSame(['people' => 6, 'guests' => 4, 'companions' => 2], $list['counts'] ?? null);
        $ire = $this->listed('Ìrè Adébáyọ̀');
        self::assertSame(
            ['email' => 'ire@example.com', 'mobile' => '+2348031234567', 'reply' => 'noReply', 'invitation' => null],
            Dict\select_keys($ire, ['email', 'mobile', 'reply', 'invitation']),
        );
        self::assertSame(
            ['tree_nuts'],
            Type\shape(['allergies' => Type\vec(Type\string())], true)->coerce($ire['needs'] ?? null)['allergies'],
        );
        self::assertSame(
            ['Family', 'Work'],
            Vec\sort(Vec\map(
                Type\vec(Type\shape(['name' => Type\string()], true))->coerce($list['groups'] ?? []),
                static fn (array $group): string => $group['name'],
            )),
        );

        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestImporter::IMPORTED]);
        self::assertCount(1, $entries);
        self::assertSame(
            [
                'created' => [null, 3],
                'updated' => [null, 0],
                'fixed' => [null, 4],
                'skipped' => [null, 1],
                'dropped' => [null, 2],
                'kept' => [null, 0],
            ],
            $entries[0]->getChanges(),
        );
        $sources = Vec\map(
            self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestAdder::ADDED]),
            static fn (AuditEntry $entry): mixed => $entry->getChanges()['source'][1] ?? null,
        );
        self::assertSame(
            ['spreadsheet' => 5, 'typed' => 1],
            Dict\sort_by_key(Dict\count_values(Vec\filter_nulls(Vec\map($sources, static fn (mixed $source): ?string => \is_string(
                $source,
            )
                    ? $source
                    : null)))),
        );
    }

    #[Test]
    public function aRowThatFailsItsChecksCreatesNobodyAndEachRefusalNamesItsFileRow(): void
    {
        $this->import([
            ['row' => 2, 'fullName' => 'Kofi Mensah'],
            ['row' => 12, 'fullName' => 'Ama Owusu', 'email' => 'ama.example.com'],
            ['row' => 40, 'fullName' => ' ', 'companions' => 11],
            ['row' => 41, 'fullName' => 'Bisi', 'needs' => ['allergies' => ['nuts']]],
        ]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(
            ['rows.12.email', 'rows.40.companions', 'rows.40.fullName', 'rows.41.needs'],
            Vec\sort(Vec\keys($this->violations())),
        );
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aRowToCreateThatNowMatchesAGuestByEmailOrMobileFailsAsThatRowAndNameAloneNeverMatches(): void
    {
        $this->as('POST', $this->guests(), ['fullName' => 'Ada Obi', 'email' => 'Ada@Example.com']);
        $this->as('POST', $this->guests(), [
            'fullName' => 'Kofi Mensah',
            'mobile' => ['countryCode' => 'NG', 'number' => '0803 123 4567'],
        ]);
        $this->as('POST', $this->guests(), ['fullName' => 'Lucas Moreau', 'email' => 'lucas@example.com']);

        $this->import([
            ['row' => 3, 'fullName' => 'Ada O.', 'email' => 'ada@example.com'],
            ['row' => 4, 'fullName' => 'K. Mensah', 'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567']],
            ['row' => 5, 'fullName' => 'Lucas Moreau', 'email' => 'lucas.moreau@example.com'],
        ]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['rows.3.listed', 'rows.4.listed'], Vec\sort(Vec\keys($this->violations())));
        self::assertSame(
            [ErrorCode::GuestAlreadyListed->value],
            Vec\unique(Vec\map(
                Type\vec(Type\shape(['code' => Type\string()], true))->coerce($this->last()['violations'] ?? []),
                static fn (array $one): string => $one['code'],
            )),
        );
        self::assertSame(3, $this->people());
    }

    #[Test]
    public function updateTheirDetailsAddsOnlyWhatTheGuestHasNotGotAndOnlyToAGuestOfThisEvent(): void
    {
        $ada = $this->add([
            'fullName' => 'Ada Obi',
            'email' => 'ada@example.com',
            'companions' => [['fullName' => 'Obi Okafor']],
            'needs' => ['allergies' => ['peanuts'], 'note' => 'Hers'],
        ]);
        $home = $this->eventId;
        $this->eventId = $this->event();
        $stranger = $this->add(['fullName' => 'Stranger']);
        $this->eventId = $home;

        $this->import([['row' => 2, 'fullName' => 'Ada', 'update' => $stranger]]);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['rows.2.update'], Vec\keys($this->violations()));

        $body = $this->import([[
            'row' => 2,
            'fullName' => 'Ada Obi-Okafor',
            'email' => 'other@example.com',
            'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567'],
            'companions' => 3,
            'needs' => ['allergies' => ['sesame'], 'diet' => ['halal'], 'note' => 'From the file'],
            'group' => ['name' => 'Family'],
            'update' => $ada,
        ]]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(['created' => [], 'updated' => 1], $body);
        $after = $this->listed('Ada Obi');
        self::assertSame(
            ['email' => 'ada@example.com', 'mobile' => '+2348031234567'],
            Dict\select_keys($after, ['email', 'mobile']),
        );
        self::assertCount(3, Type\vec(Type\mixed())->coerce($after['companions'] ?? null));
        $needs = Type\shape([
            'allergies' => Type\vec(Type\string()),
            'diet' => Type\vec(Type\string()),
            'note' => Type\nullable(Type\string()),
        ], true)->coerce($after['needs'] ?? null);
        self::assertSame([['peanuts', 'sesame'], ['halal'], 'Hers'], [
            $needs['allergies'],
            $needs['diet'],
            $needs['note'],
        ]);
    }

    #[Test]
    public function aFreeEventWithRoomForFewerThanTheFileIsRefusedWholeAndOneWithExactlyEnoughIsCreated(): void
    {
        self::service(ScriptedHardLimits::class)->enforce();
        $this->seed(95);

        $this->import([
            ['row' => 2, 'fullName' => 'Bisi Okoro', 'companions' => 2],
            ['row' => 3, 'fullName' => 'Kofi Mensah'],
            ['row' => 4, 'fullName' => 'Ama Owusu', 'companions' => 1],
        ]);

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::PlanLimitReached->type(), $this->last()['type'] ?? null);
        self::assertSame(
            ['limit' => 'guests_per_event', 'used' => 95, 'allowed' => 100, 'adding' => 6],
            Dict\select_keys($this->last(), ['limit', 'used', 'allowed', 'adding']),
        );
        self::assertSame(95, $this->people());

        $this->import([
            ['row' => 2, 'fullName' => 'Bisi Okoro', 'companions' => 2],
            ['row' => 3, 'fullName' => 'Kofi Mensah', 'email' => 'not an email'],
        ]);
        self::assertSame(422, $this->statusCode(), 'a bad row is answered before the plan');

        $this->import([
            ['row' => 2, 'fullName' => 'Bisi Okoro', 'companions' => 2],
            ['row' => 3, 'fullName' => 'Kofi Mensah'],
            ['row' => 4, 'fullName' => 'Ama Owusu'],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(100, $this->people());
    }

    #[Test]
    public function companionsUpdateTheirDetailsAddsCountTowardsThePlan(): void
    {
        self::service(ScriptedHardLimits::class)->enforce();
        $ada = $this->add(['fullName' => 'Ada Obi']);
        $this->seed(97);

        $this->import([[
            'row' => 2,
            'fullName' => 'Ada Obi',
            'companions' => 3,
            'update' => $ada,
        ]]);

        self::assertSame(403, $this->statusCode());
        self::assertSame(['used' => 98, 'adding' => 3], Dict\select_keys($this->last(), ['used', 'adding']));
        self::assertSame(98, $this->people());
    }

    #[Test]
    public function anImportPastTheCeilingIsRefusedWholeOnAnyPlan(): void
    {
        self::service(ScriptedHardLimits::class)->enforce();
        self::service(PlanChanger::class)
            ->change($this->organisation, Plan::Enterprise, 'Ada at Soirely', 'A test reaches the ceiling.');
        self::em()->flush();
        $this->seed(HardLimits::EVENT_CAPACITY - 2);

        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro', 'companions' => 2]]);

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::EventCapacityReached->type(), $this->last()['type'] ?? null);
        self::assertSame(
            ['ceiling' => 10_000, 'onEvent' => 9_998, 'adding' => 3],
            Dict\select_keys($this->last(), ['ceiling', 'onEvent', 'adding']),
        );
        self::assertSame(HardLimits::EVENT_CAPACITY - 2, $this->people());
    }

    #[Test]
    public function aReadOnlyOrganisationImportsNothingIntoADraftEvenPastAPlanLimit(): void
    {
        self::service(ScriptedHardLimits::class)->enforce();
        $this->seed(99);
        $this->readOnly();

        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro', 'companions' => 2]]);

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::BillingReadOnly->type(), $this->last()['type'] ?? null);
        self::assertSame(99, $this->people());
    }

    #[Test]
    public function aReadOnlyOrganisationIsAnsweredBeforeAnyRowIsChecked(): void
    {
        $this->readOnly();

        $this->import([['row' => 2, 'fullName' => 'Ama Owusu', 'email' => 'ama.example.com']]);

        self::assertSame(403, $this->statusCode());
        self::assertSame(ErrorCode::BillingReadOnly->type(), $this->last()['type'] ?? null);
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aLaterRowToCreateWithTheSameEmailOrMobileAsAnEarlierOneFailsAsThatRow(): void
    {
        $this->import([
            ['row' => 2, 'fullName' => 'Ada Obi', 'email' => 'Ada@Example.com'],
            ['row' => 3, 'fullName' => 'Ada O.', 'email' => 'ada@example.com'],
            ['row' => 4, 'fullName' => 'Kofi Mensah', 'mobile' => ['countryCode' => 'NG', 'number' => '0803 123 4567']],
            ['row' => 5, 'fullName' => 'K. Mensah', 'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567']],
            ['row' => 6, 'fullName' => 'Ada Obi'],
        ]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['rows.3.listed', 'rows.5.listed'], Vec\sort(Vec\keys($this->violations())));
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function updatingAGuestWhoAlreadyHasAGroupMakesNoGroup(): void
    {
        $ada = $this->add(['fullName' => 'Ada Obi', 'email' => 'ada@example.com', 'group' => ['name' => 'Family']]);

        $body = $this->import([['row' => 2, 'fullName' => 'Ada Obi', 'group' => ['name' => 'Work'], 'update' => $ada]]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(
            ['Family'],
            Vec\map(
                Type\vec(Type\shape(['name' => Type\string()], true))->coerce($this->as('GET', $this->guests())['groups'] ?? []),
                static fn (array $group): string => $group['name'],
            ),
        );
    }

    #[Test]
    public function aReadOnlyOrganisationStillImportsIntoALiveEvent(): void
    {
        $this->readOnly();
        self::service(Connection::class)
            ->executeStatement("UPDATE events SET status = 'live' WHERE id = :id", ['id' => $this->eventId]);

        $body = $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function aReadOnlyOrganisationStillImportsIntoALiveEventPastItsEnd(): void
    {
        $this->readOnly();
        self::service(Connection::class)->executeStatement(
            "UPDATE events SET status = 'live', starts_at = '2020-06-12 16:00:00', ends_at = '2020-06-13 01:00:00', starts_at_utc = '2020-06-12 16:00:00', ends_at_utc = '2020-06-13 01:00:00' WHERE id = :id",
            ['id' => $this->eventId],
        );

        $body = $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']]);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function importingNeedsGuestsManage(): void
    {
        $viewer = self::service(UserRegistrar::class)->register('viewer@ire.events', 'Viewer', self::PASSWORD)->user;
        self::onboard($viewer, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()
            ->getRepository(Role::class)
            ->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]));
        self::em()->persist(
            new Membership($this->organisation, $viewer, $role, MembershipStatus::Active, new DateTimeImmutable()),
        );
        self::em()->flush();
        self::onEvent($viewer, $this->eventId, EventRole::CanView);

        $this->as(
            'POST',
            $this->guests() . '/import',
            ['rows' => [['row' => 2, 'fullName' => 'Kofi Mensah']]],
            $viewer,
        );

        self::assertSame(403, $this->statusCode());
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aFileAtTheRowLimitIsCreatedWhole(): void
    {
        $this->client->disableReboot();
        $held = new HeldAtFlushListener();
        self::em()->getEventManager()->addEventListener([Events::postFlush], $held);

        $this->import(Vec\map(Vec\range(1, GuestImportRules::ROWS_MOST), static fn (int $n): array => [
            'row' => $n + 1,
            'fullName' => 'Guest ' . $n,
            'email' => "guest{$n}@example.com",
            'companions' => $n % 2,
            'needs' => 0 === $n % 50 ? ['allergies' => ['tree_nuts']] : null,
            'group' => ['name' => 'Table ' . ($n % 10)],
        ]));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertCount(GuestImportRules::ROWS_MOST, Type\vec(Type\string())->coerce($this->last()['created'] ?? null));
        self::assertGreaterThan(0, $held->most);
        self::assertLessThan(GuestImportRules::ROWS_MOST, $held->most, 'the import let go of each batch it wrote');
        self::assertSame(GuestImportRules::ROWS_MOST + GuestImportRules::ROWS_MOST / 2, $this->people());
    }

    #[Test]
    public function anImportTellsEveryOpenListToReadAgainWithTheNewHeadcount(): void
    {
        $hub = self::service(RecordingHub::class);
        $hub->published = [];

        $this->import([['row' => 2, 'fullName' => 'Kemi Olatunji', 'companions' => 1]]);

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $guests = $hub->lastOn(RealtimeTopic::EventGuests->for($this->eventId)) ?? self::fail('nothing published to the list');
        self::assertSame(['guests' => 'changed'], Json\decode($guests->getData()));
        $headcount = $hub->lastOn(RealtimeTopic::EventHeadcount->for($this->eventId)) ?? self::fail('no headcount published');
        self::assertSame(2, Type\shape(['headcount' => Type\shape(['counts' => Type\shape(['onList' => Type\int()], true)], true)], true)->coerce(Json\decode($headcount->getData()))['headcount']['counts']['onList']);
    }

    #[Test]
    public function aLiveUpdateThatThrowsChangesNothingInTheAnswerAndIsLogged(): void
    {
        $hub = self::service(RecordingHub::class);
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        $hub->breaksWith = new LogicException('the live update broke');

        $this->import(Vec\map(Vec\range(1, 3), static fn (int $n): array => [
            'row' => $n + 1,
            'fullName' => 'Guest ' . $n,
            'email' => "guest{$n}@example.com",
            'companions' => 1,
        ]));
        $hub->breaksWith = null;

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertCount(3, Type\vec(Type\string())->coerce($this->last()['created'] ?? null));
        self::assertSame(6, $this->people());
        self::assertSame(
            ['Guest 1' => 1, 'Guest 2' => 1, 'Guest 3' => 1],
            Dict\count_values(Vec\map(
                Type\vec(Type\shape(['fullName' => Type\string()], true))->coerce($this->as('GET', $this->guests())['guests'] ?? []),
                static fn (array $guest): string => $guest['fullName'],
            )),
        );
        self::assertTrue($records->hasRecordThatPasses(
            static fn (LogRecord $record): bool => LogicException::class === ($record->context['exception'] ?? null),
            Level::Error,
        ), 'the failed live update is logged');
    }

    #[Test]
    public function theSameKeyAgainAnswersAsTheImportItCreatedAndCreatesNothing(): void
    {
        $rows = [['row' => 2, 'fullName' => 'Bisi Okoro'], ['row' => 3, 'fullName' => 'Kofi Mensah', 'companions' => 1]];
        $first = $this->import($rows, ['dropped' => 1], 'lost-answer');
        self::assertSame(201, $this->statusCode(), Json\encode($first));

        $again = $this->import($rows, ['dropped' => 1], 'lost-answer');

        self::assertSame(201, $this->statusCode(), Json\encode($again));
        self::assertSame($first, $again);
        self::assertSame(3, $this->people());
        self::assertCount(1, self::em()->getRepository(AuditEntry::class)->findBy(['action' => GuestImporter::IMPORTED]));
    }

    #[Test]
    public function rowsWithNeitherEmailNorMobileImportedAgainUnderANewKeyAreCreatedAgain(): void
    {
        $rows = [['row' => 2, 'fullName' => 'Bisi Okoro']];
        $this->import($rows, [], 'first');
        $this->import($rows, [], 'second');

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(2, $this->people());
    }

    #[Test]
    public function theSameKeyWithOtherRowsIsRefusedAndCreatesNothing(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']], [], 'reused');

        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro'], ['row' => 3, 'fullName' => 'Ama Owusu']], [], 'reused');

        self::assertSame(422, $this->statusCode());
        self::assertSame(ErrorCode::IdempotencyKeyReused->type(), $this->last()['type'] ?? null);
        self::assertSame('This Idempotency-Key was already used to import different rows. Nobody was created.', $this->last()['detail'] ?? null);
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function anImportWithNoKeyABlankOneOrOneOver255CharactersIsRefusedAndCreatesNothing(): void
    {
        foreach ([null, '  ', Str\repeat('k', 256)] as $key) {
            $this->as('POST', $this->guests() . '/import', ['rows' => [['row' => 2, 'fullName' => 'Bisi Okoro']]], key: $key);

            self::assertSame(400, $this->statusCode());
            self::assertSame(ErrorCode::IdempotencyKeyRequired->type(), $this->last()['type'] ?? null);
            self::assertSame('Send an Idempotency-Key with each import. Nobody was created.', $this->last()['detail'] ?? null);
        }

        self::assertSame(0, $this->people());
    }

    #[Test]
    public function aRefusedImportKeepsNothingAgainstItsKey(): void
    {
        $this->readOnly();
        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']], [], 'refused-first');
        self::assertSame(403, $this->statusCode());
        self::service(SubscriptionRepository::class)
            ->findCurrentOf($this->organisation->getId())
            ->changeStatus(SubscriptionStatus::Active, new DateTimeImmutable());
        self::em()->flush();

        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']], [], 'refused-first');

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(1, $this->people());
    }

    #[Test]
    public function aKeyIsKept24HoursAndThenImportsAfresh(): void
    {
        $rows = [['row' => 2, 'fullName' => 'Bisi Okoro']];
        $this->import($rows, [], 'a-day');
        self::mockTime(new DateTimeImmutable('2026-12-02T13:19:00+00:00'));
        $this->import($rows, [], 'a-day');
        self::assertSame(1, $this->people());

        self::mockTime(new DateTimeImmutable('2026-12-02T13:21:00+00:00'));
        $this->import([['row' => 2, 'fullName' => 'Ama Owusu']], [], 'a-day');

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(2, $this->people());
    }

    #[Test]
    public function keysOlderThanTwentyFourHoursAreDeletedEveryHourAndTheRestKept(): void
    {
        $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']], [], 'old');
        self::em()->getConnection()->executeStatement("UPDATE guest_imports SET imported_at = imported_at - INTERVAL '25 hours'");
        $this->import([['row' => 2, 'fullName' => 'Ama Owusu']], [], 'fresh');
        $this->as('POST', $this->guests(), ['fullName' => 'Older Add'], key: 'old-add');
        self::assertSame(201, $this->statusCode());
        $this->as('POST', $this->guests(), ['fullName' => 'Recent Add'], key: 'fresh-add');
        self::assertSame(201, $this->statusCode());
        $connection = self::em()->getConnection();
        $connection->executeStatement('UPDATE guests SET created_at = :old WHERE add_key = :key', ['old' => '2026-11-30 12:20:00', 'key' => 'old-add']);
        $connection->executeStatement('UPDATE guests SET created_at = :recent WHERE add_key = :key', ['recent' => '2026-12-01 12:20:00', 'key' => 'fresh-add']);

        $tester = new CommandTester(new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find('app:guest-imports:expire'));
        $tester->execute(['--dry-run' => true]);
        self::assertStringContainsString('Would delete 1 guest import keys.', $tester->getDisplay());
        self::assertStringContainsString('Would delete 1 guest add keys.', $tester->getDisplay());
        self::assertIsString($connection->fetchOne("SELECT add_fingerprint FROM guests WHERE full_name = 'Older Add'"));
        $tester->execute([]);
        $tester->assertCommandIsSuccessful();

        self::assertSame([null, 'fresh'], self::em()->getConnection()->fetchFirstColumn('SELECT idempotency_key FROM guest_imports ORDER BY imported_at'), 'the 25-hour-old key is gone, its run and the fresh key kept');
        self::assertSame(['add_key' => null, 'add_fingerprint' => null], $connection->fetchAssociative("SELECT add_key, add_fingerprint FROM guests WHERE full_name = 'Older Add'"));
        self::assertSame('fresh-add', $connection->fetchOne("SELECT add_key FROM guests WHERE full_name = 'Recent Add'"));
    }

    #[Test]
    public function anImportWhoseKeyIsStillInProgressIsRefusedAndCreatesNothing(): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement('SELECT pg_advisory_lock(hashtextextended(:hold, 0))', ['hold' => GuestImports::holdFor($event, $this->owner, 'in-progress')]);

        try {
            $this->import([['row' => 2, 'fullName' => 'Bisi Okoro']], [], 'in-progress');
        } finally {
            $elsewhere->close();
        }

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::Conflict->type(), $this->last()['type'] ?? null);
        self::assertSame(0, $this->people());
    }

    #[Test]
    public function fortyNineNigerianNumbersStartNoCountAndFiftyMoreCountThemAfterTheAnswer(): void
    {
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        $this->seedNigerian(1, 150);

        $this->import($this->nigerianRows(151, 49));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->nigeriaAlerts($records));

        $this->import($this->nigerianRows(200, 50));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['People in Nigeria on guest lists are at 249; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).'], $this->nigeriaAlerts($records));
    }

    #[Test]
    public function anImportThatFailsAddsNobodyAndStartsNoCount(): void
    {
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        $this->seedNigerian(1, 150);

        $this->import([...$this->nigerianRows(151, 50), ['row' => 999, 'fullName' => 'Listed already', 'mobile' => ['countryCode' => 'NG', 'number' => '+2348030000001']]]);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(150, $this->people());
        self::assertSame([], $this->nigeriaAlerts($records));
    }

    #[Test]
    public function numbersAddedToListedGuestsCountTowardsTheFifty(): void
    {
        $records = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($records);
        $this->seedNigerian(1, 150);
        $rows = Vec\map(Vec\range(1, 50), fn (int $n): array => [
            ...$this->nigerianRows(150 + $n, 1)[0],
            'update' => $this->add(['fullName' => 'Guest ' . (150 + $n)]),
        ]);

        $this->import($rows);

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(50, $this->last()['updated'] ?? null);
        self::assertSame(['People in Nigeria on guest lists are at 200; at 200 Soirely Ltd is of major importance to the NDPC (sc-127912).'], $this->nigeriaAlerts($records));
    }

    /** @return list<array<string, mixed>> */
    private function nigerianRows(int $from, int $count): array
    {
        return Vec\map(Vec\range($from, $from + $count - 1), static fn (int $n): array => [
            'row' => $n,
            'fullName' => 'Guest ' . $n,
            'mobile' => ['countryCode' => 'NG', 'number' => Str\format('+234803%07d', $n)],
        ]);
    }

    private function seedNigerian(int $from, int $count): void
    {
        self::service(Connection::class)
            ->executeStatement(
                "INSERT INTO guests (id, event_id, full_name, name_key, mobile, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, '+234803' || LPAD(n::text, 7, '0'), 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(CAST(:from AS int), CAST(:to AS int)) AS n",
                ['event' => $this->eventId, 'from' => $from, 'to' => $from + $count - 1],
            );
    }

    /** @return list<string> */
    private function nigeriaAlerts(TestHandler $records): array
    {
        return Vec\map(
            Vec\filter($records->getRecords(), static fn (LogRecord $record): bool => 'people_in_nigeria' === ($record->context['symptom'] ?? null)),
            static fn (LogRecord $record): string => $record->message,
        );
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @param array<string, int>         $counts
     * @param ?string                    $key    a fresh one for each import when none is given
     *
     * @return array<string, mixed>
     */
    private function import(array $rows, array $counts = [], ?string $key = null): array
    {
        return $this->as('POST', $this->guests() . '/import', ['rows' => $rows, 'file' => 'Guests.xlsx', 'read' => Iter\count($rows), ...$counts], key: $key ?? Uuid::v4()->toRfc4122());
    }

    /** @param array<string, mixed> $guest */
    private function add(array $guest): string
    {
        $body = $this->as('POST', $this->guests(), $guest);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    /** @return array<string, mixed> */
    private function listed(string $name): array
    {
        return
            Iter\search(
                Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', $this->guests())['guests'] ?? []),
                static fn (array $one): bool => $name === $one['fullName'],
            ) ?? self::fail('no ' . $name)
        ;
    }

    private function event(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => "Amara & Tobi's wedding",
            'type' => 'wedding',
            'startsAt' => '2030-11-14T16:00',
            'endsAt' => '2030-11-15T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function readOnly(): void
    {
        self::service(SubscriptionRepository::class)
            ->findCurrentOf($this->organisation->getId())
            ->changeStatus(SubscriptionStatus::ReadOnly, new DateTimeImmutable());
        self::em()->flush();
    }

    private function seed(int $people): void
    {
        self::service(Connection::class)
            ->executeStatement(
                "INSERT INTO guests (id, event_id, full_name, name_key, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, :people) AS n",
                ['event' => $this->eventId, 'people' => $people],
            );
    }

    private function people(): int
    {
        return Type\int()->coerce(self::service(Connection::class)
            ->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :event AND removed_at IS NULL', [
                'event' => $this->eventId,
            ]));
    }

    private function guests(): string
    {
        return '/api/events/' . $this->eventId . '/guests';
    }

    /** @return array<string, string> */
    private function violations(): array
    {
        $violations = Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))
            ->coerce($this->last()['violations'] ?? []);

        return Dict\from_entries(Vec\map($violations, static fn (array $one): array => [
            $one['propertyPath'],
            $one['message'],
        ]));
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
