<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Tests\Double\Messaging\RecordingHub;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mercure\Update;

/** sc-4023: a request is added at a table, shown on Floor, and owned by whoever takes it first. */
final class GuestRequestsTest extends ServiceTestCase
{
    private User $bisi;

    private User $reader;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bisi = $this->verifiedUser('bisi@lagoslights.example', 'Bisi Waiter');
        $this->reader = $this->verifiedUser('ola@lagoslights.example', 'Ola Reader');

        foreach (['bisi' => 'can_work_floor', 'ola' => 'can_view'] as $who => $level) {
            $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $who . '@lagoslights.example', 'role' => $level]);
            self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        }
    }

    /** @return iterable<string, array{string, string|null}> */
    public static function kinds(): iterable
    {
        yield 'something for the table' => ['table', null];
        yield 'a moment' => ['moment', '1'];
        yield 'other' => ['other', '2'];
    }

    #[Test]
    #[DataProvider('kinds')]
    public function eachKindIsAddedForTheTableOrASeatAndShownOnFloor(string $kind, ?string $seat): void
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => $seat, 'kind' => $kind, 'words' => '  A high chair  ']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        $request = $this->floorRequests()[0];
        self::assertSame($body['id'], $request['id']);
        self::assertSame([$this->tableKey(), $seat, $kind, 'A high chair', null], [$request['table'], $request['seat'], $request['kind'], $request['words'], $request['takenBy']]);
        self::assertSame('moment' !== $kind, $request['canTake']);
    }

    #[Test]
    public function aKindAndWordsAreRequiredAndNothingIsStoredWithoutThem(): void
    {
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => null, 'words' => '   ']);
        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['kind', 'words'], Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? $this->last()['errors'] ?? []), static fn (array $one): string => $one['propertyPath']));

        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'other', 'words' => Str\repeat('x', 201)]);
        self::assertSame(422, $this->statusCode());
        self::assertSame([], $this->floorRequests());
    }

    #[Test]
    public function theFirstToTakeItHasItAndASecondTakeIsRefusedWithA409WhileTheRaceItselfRestsOnTheLockAndRefreshInTake(): void
    {
        $id = $this->add('table');

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/taken');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $taken = $this->floorRequests()[0];
        self::assertSame(['name' => 'Bisi Waiter', 'you' => true], $taken['takenBy']);
        self::assertFalse($taken['canTake']);

        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/taken');
        $this->assertRefused(409, ErrorCode::RequestNotTaken->type());
        $after = $this->floorRequests()[0];
        self::assertSame(['name' => 'Bisi Waiter', 'you' => false], $after['takenBy']);
        self::assertSame($taken['takenAt'], $after['takenAt']);
    }

    #[Test]
    public function addingAndTakingARequestTellsEveryOtherDeviceOnTheServiceTopic(): void
    {
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        $id = $this->add('table');
        self::assertSame([['requests' => true]], $this->toldOnService($hub));

        $hub->published = [];
        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/taken');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['requests' => true]], $this->toldOnService($hub));
    }

    #[Test]
    public function aTablesPeopleNameTheCallerAsYouByTheRosterNotByANamesake(): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        foreach (['bisi@lagoslights.example', 'another.bisi@lagoslights.example'] as $address) {
            self::service(StaffRoster::class)->add($event, new StaffDetails('Bisi Waiter', null, $address), null, null, $owner, allowShared: true)->setStation($station);
        }
        self::em()->flush();

        $this->caller = $this->bisi;
        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));
        $course = Type\shape(['tables' => Type\vec(Type\shape(['people' => Type\vec(Type\shape(['name' => Type\string(), 'you' => Type\bool()], true))], true))], true)->coerce(Type\vec(Type\mixed())->coerce($floor['courses'])[0]);
        $people = Vec\sort_by($course['tables'][0]['people'], static fn (array $one): int => $one['you'] ? 1 : 0);
        self::assertSame([['Bisi Waiter', false], ['Bisi Waiter', true]], Vec\map($people, static fn (array $one): array => [$one['name'], $one['you']]));
    }

    #[Test]
    public function aMomentIsNeverTaken(): void
    {
        $id = $this->add('moment');

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/taken');
        $this->assertRefused(409, ErrorCode::RequestNotTaken->type());
        self::assertNull($this->floorRequests()[0]['takenBy']);
    }

    #[Test]
    public function withoutTheFloorRequestsAreNeitherShownAddedNorTaken(): void
    {
        $id = $this->add('other');
        $this->caller = $this->reader;

        $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'other', 'words' => 'Water']);
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
        $this->post('/requests/' . $id . '/taken');
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
    }

    private function add(string $kind): string
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => $kind, 'words' => 'Happy birthday song']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['id']);
    }

    /** @return list<mixed> */
    private function toldOnService(RecordingHub $hub): array
    {
        $topic = ['events/' . $this->event->getId()->toRfc4122() . '/service'];

        return Vec\map(Vec\filter($hub->published, static fn (Update $update): bool => $topic === $update->getTopics()), static fn (Update $update): mixed => Json\decode($update->getData()));
    }

    /** @return list<array<array-key, mixed>> */
    private function floorRequests(): array
    {
        $floor = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/floor');
        self::assertSame(200, $this->statusCode(), Json\encode($floor));

        return Type\vec(Type\mixed_dict())->coerce($floor['requests']);
    }

    private function verifiedUser(string $address, string $name): User
    {
        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt($email->getVerifiedAt() ?? new DateTimeImmutable());
        }

        self::em()->flush();

        return $user;
    }
}
