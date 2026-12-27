<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\Auditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Batch\StaffBatchAdder;
use App\Domain\Staff\Http\StaffSerialiser;
use App\Domain\Staff\Model\BatchPerson;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\RosterMemberMatch;
use App\Domain\Staff\StaffPlan;
use App\Domain\Staff\StaffRoster;
use App\Domain\Staff\StaffRosterPublisher;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\RealtimeTopic;
use App\Enum\SeededRole;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\StaffBatchRepository;
use App\Repository\StaffJobRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\Decorator\EntityManagerDecorator;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mercure\Update;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A reviewed crew list onto the roster, everyone or nobody (sc-209812). */
final class StaffBatchTest extends ApiTestCase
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
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
    }

    #[Test]
    public function fifteenPeopleGoOnTogetherOnFifteenPlacesWithOneOnTheirOwnShift(): void
    {
        $waiters = $this->shift('Waiter', 15);
        $bar = $this->shift('Bar', 1);
        $crew = self::crew(16, ['job' => $waiters['job'], 'shift' => $waiters['id']]);
        $crew[3] = [...$crew[3], 'job' => $bar['job'], 'shift' => $bar['id']];

        $this->send($crew);

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['added' => 16], $this->last());
        $plan = $this->plan();
        self::assertCount(16, $plan['staff']);
        self::assertCount(15, $this->peopleOn($waiters['id']));
        self::assertCount(1, $this->peopleOn($bar['id']));
        $fourth = Iter\search($plan['staff'], static fn (array $one): bool => 'Person 3' === $one['fullName']) ?? self::fail('no Person 3');
        self::assertSame(['+2348031110003', 'Bar', 'none'], [$fourth['mobile'], $fourth['job']['name'] ?? null, $fourth['link']]);
    }

    #[Test]
    public function fifteenPeopleForTenPlacesAddNobodyAndSayBothCounts(): void
    {
        $shift = $this->shift('Waiter', 10);
        $before = $this->as($this->owner, 'GET', $this->staff());

        $this->send(self::crew(15, ['job' => $shift['job'], 'shift' => $shift['id']]));

        self::assertSame([409, 'staff_batch_changed'], [$this->statusCode(), $this->code()]);
        self::assertSame([['shift' => $shift['id'], 'asked' => 15, 'open' => 10]], $this->last()['places'] ?? null);
        self::assertSame([], $this->last()['rows'] ?? null);
        self::assertSame($before, $this->last()['roster'] ?? null);
        self::assertSame([], $this->plan()['staff']);
        self::assertSame([], $this->peopleOn($shift['id']));
    }

    #[Test]
    public function placesTakenSinceTheReviewAreCounted(): void
    {
        $shift = $this->shift('Waiter', 2);
        $this->send(self::crew(1, ['job' => $shift['job'], 'shift' => $shift['id']]));

        $this->send([
            ['fullName' => 'Ben Carter', 'job' => $shift['job'], 'shift' => $shift['id']],
            ['fullName' => 'Cara Diaz', 'job' => $shift['job'], 'shift' => $shift['id']],
        ]);

        self::assertSame([['shift' => $shift['id'], 'asked' => 2, 'open' => 1]], $this->last()['places'] ?? null);
        self::assertCount(1, $this->plan()['staff']);
    }

    /** Two planners press Add at once: the other list's commit ends the wait for the event's lock. */
    #[Test]
    public function placesTakenWhileWaitingForTheEventsLockAreCounted(): void
    {
        $shift = $this->shift('Waiter', 1);
        $this->send(self::crew(1));
        $kunle = $this->plan()['staff'][0]['id'];
        self::em()->clear();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $fills = static function () use ($shift, $kunle): void {
            self::em()->getConnection()->executeStatement('INSERT INTO staff_shift_people (shift_id, staff_member_id) VALUES (:shift, :person)', ['shift' => $shift['id'], 'person' => $kunle]);
        };
        $em = new class(self::em(), $fills) extends EntityManagerDecorator {
            /** @param Closure(): void $fills */
            public function __construct(EntityManagerInterface $wrapped, private readonly Closure $fills)
            {
                parent::__construct($wrapped);
            }

            public function refresh(object $object, LockMode|int|null $lockMode = null): void
            {
                parent::refresh($object, $lockMode);

                if ($object instanceof Event && LockMode::PESSIMISTIC_WRITE === $lockMode) {
                    ($this->fills)();
                }
            }
        };
        $adder = new StaffBatchAdder($em, self::service(StaffBatchRepository::class), self::service(StaffMemberRepository::class), self::service(StaffJobRepository::class), self::service(StaffShiftRepository::class), self::service(RosterMemberMatch::class), self::service(StaffPlan::class), self::service(StaffSerialiser::class), self::service(StaffRosterPublisher::class), self::service(Auditor::class), self::service(ClockInterface::class));
        $person = new BatchPerson(new StaffDetails('Ben Carter', null, null), $shift['job'], $shift['id'], false, []);

        try {
            $adder->add($event, [$person], $by, IdempotencyKey::sent(Request::create('/', 'POST', server: ['HTTP_IDEMPOTENCY_KEY' => 'second']), 255, 'staff.batch_key_required'));
            self::fail('added to a shift the other list had filled');
        } catch (ApiException $refused) {
            self::assertSame(ErrorCode::StaffBatchChanged, $refused->errorCode);
            self::assertSame([['shift' => $shift['id'], 'asked' => 1, 'open' => 0]], $refused->members['places'] ?? null);
        }
    }

    #[Test]
    public function aJobOrShiftNoLongerOnTheEventIsRefusedByRow(): void
    {
        $elsewhere = $this->shift('Waiter', 5);
        $this->eventId = $this->newEvent();
        $bar = $this->shift('Bar', 5);
        $waiter = $this->job('Waiter');

        $this->send([
            ['fullName' => 'Ada Obi', 'job' => $elsewhere['job']],
            ['fullName' => 'Ben Carter', 'job' => $waiter, 'shift' => $elsewhere['id']],
            ['fullName' => 'Cara Diaz', 'job' => $waiter, 'shift' => $bar['id']],
            ['fullName' => 'Dayo Martins', 'job' => 'not-an-id'],
            ['fullName' => 'Efe Omo', 'job' => $bar['job'], 'shift' => $bar['id']],
        ]);

        self::assertSame(409, $this->statusCode());
        self::assertSame([
            ['row' => 0, 'problem' => 'job_gone'],
            ['row' => 1, 'problem' => 'shift_gone'],
            ['row' => 2, 'problem' => 'shift_job'],
            ['row' => 3, 'problem' => 'job_gone'],
        ], $this->last()['rows'] ?? null);
        self::assertSame([], $this->plan()['staff']);
    }

    #[Test]
    public function aNumberOnTheRosterIsRefusedUntilThatEntryIsConfirmed(): void
    {
        $this->send(self::crew(1));
        $kunle = $this->plan()['staff'][0]['id'];
        $shared = ['fullName' => 'Kay Ajayi', 'mobile' => self::number('+234 803 111 0000')];

        $this->send([$shared]);
        self::assertSame(409, $this->statusCode());
        self::assertSame([['row' => 0, 'problem' => 'number_shared', 'sharedWith' => [$kunle]]], $this->last()['rows'] ?? null);

        $this->send([[...$shared, 'sharedWith' => [$kunle]]]);
        self::assertSame(201, $this->statusCode());

        $this->send([[...$shared, 'fullName' => 'Bisi', 'sharedWith' => [$kunle]]]);
        self::assertSame(409, $this->statusCode(), 'somebody else joined that number since');
        self::assertCount(2, $this->plan()['staff']);
    }

    #[Test]
    public function aNumberTwiceInTheListIsConfirmedOnEachRow(): void
    {
        $two = [
            ['fullName' => 'Ben Carter', 'mobile' => self::number('0803 111 0001'), 'allowShared' => true],
            ['fullName' => 'Bola Carter', 'mobile' => self::number('+2348031110001')],
        ];

        $this->send($two);
        self::assertSame([['row' => 1, 'problem' => 'number_shared', 'sharedWith' => []]], $this->last()['rows'] ?? null);

        $this->send([$two[0], [...$two[1], 'allowShared' => true]]);
        self::assertSame(201, $this->statusCode());
        self::assertCount(2, $this->plan()['staff']);
    }

    #[Test]
    public function everyWrongFieldIsRefusedByItsRowAndNobodyIsAdded(): void
    {
        $this->send([
            ['fullName' => 'Ada Obi'],
            ['fullName' => '  ', 'email' => 'ada@'],
            ['fullName' => Str\repeat('a', 201), 'mobile' => self::number('0803 111')],
        ]);

        self::assertSame(422, $this->statusCode());
        self::assertSame(
            ['people.1.fullName', 'people.1.email', 'people.2.fullName', 'people.2.mobile'],
            Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? null), static fn (array $one): string => $one['propertyPath']),
        );
        self::assertSame([], $this->plan()['staff']);
    }

    #[Test]
    #[TestWith([0, 422])]
    #[TestWith([200, 201])]
    #[TestWith([201, 422])]
    public function aListHoldsOneTo200People(int $size, int $status): void
    {
        $this->send(self::crew($size));

        self::assertSame($status, $this->statusCode());
        self::assertCount(201 === $status ? $size : 0, $this->plan()['staff']);
    }

    #[Test]
    public function aListOverTheLimitSaysSoOnPeople(): void
    {
        $this->send(self::crew(201));

        $violation = Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true)->coerce(Type\vec(Type\mixed())->coerce($this->last()['violations'] ?? null)[0] ?? null);
        self::assertSame(
            ['people', self::service(TranslatorInterface::class)->trans('validation.staff_batch_size', ['{max}' => '200'], null, 'en')],
            [$violation['propertyPath'], $violation['message']],
        );
    }

    #[Test]
    public function theSameKeyAnswersAgainAndAddsNobodyTwiceThoughTheShiftIsNowFull(): void
    {
        $shift = $this->shift('Waiter', 3);
        $crew = self::crew(3, ['job' => $shift['job'], 'shift' => $shift['id']]);

        $this->send($crew, 'press-1');
        $this->send($crew, 'press-1');

        self::assertSame([201, ['added' => 3]], [$this->statusCode(), $this->last()]);
        self::assertCount(3, $this->plan()['staff']);

        $this->send(self::crew(2), 'press-1');
        self::assertSame([422, 'idempotency_key_reused'], [$this->statusCode(), $this->code()]);

        $this->send(self::crew(2), null);
        self::assertSame([400, 'idempotency_key_required'], [$this->statusCode(), $this->code()]);
        self::assertCount(3, $this->plan()['staff']);
    }

    #[Test]
    public function aRefusedListKeepsNoKeySoTheSamePressCanStillGoThrough(): void
    {
        $shift = $this->shift('Waiter', 1);
        $crew = self::crew(2, ['job' => $shift['job'], 'shift' => $shift['id']]);
        $this->send($crew, 'press-1');
        self::assertSame(409, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->staff('shifts/' . $shift['id']), ['startsAt' => '2027-03-06T16:00', 'endsAt' => '2027-03-06T23:00', 'needed' => 2]);
        $this->send($crew, 'press-1');

        self::assertSame(201, $this->statusCode());
        self::assertCount(2, $this->peopleOn($shift['id']));
    }

    #[Test]
    public function aKeyIsForgottenAfter24Hours(): void
    {
        $this->send(self::crew(1), 'old');
        self::mockTime(new DateTimeImmutable('2027-03-02T09:00:00Z'));
        $this->send([['fullName' => 'Ada Obi']], 'fresh');
        self::mockTime(new DateTimeImmutable('2027-03-02T10:30:00Z'));

        self::assertStringContainsString('Would delete 1 staff batch keys.', $this->expire(dryRun: true));
        self::assertStringContainsString('Deleted 1 staff batch keys.', $this->expire());
        self::assertSame(['fresh'], self::em()->getConnection()->fetchFirstColumn('SELECT idempotency_key FROM staff_batches'));
        self::assertCount(2, $this->plan()['staff']);
    }

    #[Test]
    public function theAuditTellsPasteFromTypingAndHoldsNoContact(): void
    {
        $this->as($this->owner, 'POST', $this->staff(), ['fullName' => 'Typed Person', 'mobile' => self::number('0803 111 0099')]);
        $this->send(self::crew(2));

        $entries = self::em()->getRepository(AuditEntry::class)->findBy(['action' => StaffRoster::ADDED], ['id' => 'ASC']);

        self::assertSame(['typed', 'pasted', 'pasted'], Vec\map($entries, static fn (AuditEntry $entry): mixed => $entry->getChanges()['source'][1] ?? null));
        foreach ($entries as $entry) {
            self::assertSame(['source'], Vec\keys($entry->getChanges()));
        }
    }

    #[Test]
    public function theRosterIsPublishedOnceAndNobodyIsSentAnything(): void
    {
        $shift = $this->shift('Waiter', 5);
        $hub = self::service(RecordingHub::class);
        $hub->published = [];

        $this->send(self::crew(5, ['job' => $shift['job'], 'shift' => $shift['id']]));

        $rosters = Vec\filter($hub->published, fn (Update $update): bool => Iter\contains($update->getTopics(), RealtimeTopic::EventStaff->for($this->eventId)));
        self::assertCount(1, $rosters);
        $connection = self::em()->getConnection();
        self::assertSame(0, (int) $connection->fetchOne("SELECT COUNT(*) FROM notification_deliveries WHERE recipient_kind = 'staff'"));
        self::assertSame(0, (int) $connection->fetchOne('SELECT COUNT(*) FROM staff_link_tokens'));
    }

    #[Test]
    public function aMemberIsNamedBeforehandAndLinkedKeepingTheTypedName(): void
    {
        $mara = $this->member('amara@ire.events', 'Amara Obi', null);
        $phone = new PhoneNumber(self::em()->find(User::class, $mara->getId()) ?? self::fail('no user'), '+2348031110042', isPrimary: true, countryCode: 'NG');
        $phone->setVerifiedAt(new DateTimeImmutable());
        self::em()->persist($phone);
        self::em()->flush();

        $this->as($this->owner, 'POST', $this->staff('member-matches'), ['people' => [
            ['mobile' => '+2348031110042', 'email' => null],
            ['mobile' => null, 'email' => 'amara@ire.events'],
            ['mobile' => '+2348031110043', 'email' => 'nobody@else.where'],
        ]]);
        self::assertSame([200, ['Amara Obi', 'Amara Obi', null]], [$this->statusCode(), $this->last()['members'] ?? null]);
        self::assertSame([], $this->plan()['staff']);

        $this->send([['fullName' => 'Mara Obi', 'mobile' => self::number('0803 111 0042')]]);
        self::assertSame('Mara Obi', $this->plan()['staff'][0]['fullName']);
        self::assertSame($mara->getId()->toRfc4122(), self::em()->getConnection()->fetchOne('SELECT member_id FROM staff_members'));
    }

    #[Test]
    public function onlyWhoeverMayManageStaffOnThisEventCanAddOrLookUp(): void
    {
        $viewer = $this->member('ada@ire.events', 'Ada Obi', EventRole::CanView);
        $uninvited = $this->member('kemi@ire.events', 'Kemi Ade', null);
        $stranger = $this->account('stranger@else.where', 'Stranger');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        foreach ([[$viewer, 403], [$uninvited, 404], [$stranger, 404]] as [$who, $status]) {
            $this->send(self::crew(1), 'press', $who);
            self::assertSame($status, $this->statusCode());
            $this->as($who, 'POST', $this->staff('member-matches'), ['people' => [['mobile' => null, 'email' => 'a@b.co']]]);
            self::assertSame($status, $this->statusCode());
        }

        self::assertSame([], $this->plan()['staff']);
    }

    #[Test]
    public function onceTheStaffingWasErasedNobodyIsAdded(): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET staffing_erased_at = NOW() WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();

        $this->send(self::crew(1));

        self::assertSame([409, 'staffing_erased'], [$this->statusCode(), $this->code()]);
        self::assertSame(0, (int) self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM staff_members'));
    }

    /**
     * @param array<string, mixed> $more
     *
     * @return list<array<string, mixed>>
     */
    private static function crew(int $size, array $more = []): array
    {
        return 0 === $size ? [] : Vec\map(Vec\range(0, $size - 1), static fn (int $at): array => [
            'fullName' => 'Person ' . $at,
            'mobile' => self::number('0803 111 ' . Str\pad_left((string) $at, 4, '0')),
            ...$more,
        ]);
    }

    /** @return array{countryCode: string, number: string} */
    private static function number(string $typed): array
    {
        return ['countryCode' => 'NG', 'number' => $typed];
    }

    /** @param list<array<string, mixed>> $people */
    private function send(array $people, ?string $key = '', ?User $by = null): void
    {
        static $presses = 0;
        ++$presses;
        $this->as($by ?? $this->owner, 'POST', $this->staff('batch'), ['people' => $people], '' === $key ? 'press-' . $presses . '-auto' : $key);
    }

    private function expire(bool $dryRun = false): string
    {
        $tester = new CommandTester(new Application($this->client->getKernel())->find('app:staff-batches:expire'));
        $tester->execute($dryRun ? ['--dry-run' => true] : []);

        return $tester->getDisplay();
    }

    /** @return array{id: string, job: string} */
    private function shift(string $job, int $needed): array
    {
        $id = $this->job($job);
        $this->as($this->owner, 'POST', $this->staff('shifts'), ['job' => $id, 'startsAt' => '2027-03-06T16:00', 'endsAt' => '2027-03-06T23:00', 'needed' => $needed]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $made = Iter\search($this->plan()['shifts'], static fn (array $one): bool => $one['job'] === $id) ?? self::fail('no shift');

        return ['id' => $made['id'], 'job' => $id];
    }

    private function job(string $name): string
    {
        return Iter\search($this->plan()['jobs'], static fn (array $job): bool => $job['name'] === $name)['id'] ?? self::fail('no job ' . $name);
    }

    /** @return list<string> */
    private function peopleOn(string $shift): array
    {
        return Iter\search($this->plan()['shifts'], static fn (array $one): bool => $one['id'] === $shift)['people'] ?? self::fail('no shift');
    }

    /** @return array{staff: list<array{id: string, fullName: string, mobile: ?string, link: string, job: ?array{id: string, name: string}, ...}>, jobs: list<array{id: string, name: string, ...}>, shifts: list<array{id: string, job: string, people: list<string>, ...}>} */
    private function plan(): array
    {
        $body = $this->as($this->owner, 'GET', $this->staff());

        return [
            'staff' => Type\vec(Type\shape([
                'id' => Type\string(),
                'fullName' => Type\string(),
                'mobile' => Type\nullable(Type\string()),
                'link' => Type\string(),
                'job' => Type\nullable(Type\shape(['id' => Type\string(), 'name' => Type\string()])),
            ], true))->coerce($body['staff'] ?? null),
            'jobs' => Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($body['jobs'] ?? null),
            'shifts' => Type\vec(Type\shape(['id' => Type\string(), 'job' => Type\string(), 'people' => Type\vec(Type\string())], true))->coerce($body['shifts'] ?? null),
        ];
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function staff(?string $rest = null): string
    {
        return '/api/events/' . $this->eventId . '/staff' . (null === $rest ? '' : '/' . $rest);
    }

    private function code(): ?string
    {
        $type = $this->last()['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, string $name, ?EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        if (null !== $on) {
            self::onEvent($user, $this->eventId, $on);
        }

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...(null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]),
        ], content: null === $body ? null : Json\encode($body));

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
