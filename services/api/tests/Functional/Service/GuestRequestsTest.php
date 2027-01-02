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
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mercure\Update;

/** sc-4023: a request is added at a table, shown on Floor, and owned by whoever takes it first. sc-105569: it ends Done, or Declined with a reason, by whoever may close it. */
final class GuestRequestsTest extends ServiceTestCase
{
    private User $bisi;

    private User $reader;

    private User $grace;

    private User $lead;

    protected function setUp(): void
    {
        parent::setUp();
        $this->bisi = $this->verifiedUser('bisi@lagoslights.example', 'Bisi Waiter');
        $this->reader = $this->verifiedUser('ola@lagoslights.example', 'Ola Reader');
        $this->grace = $this->verifiedUser('grace@lagoslights.example', 'Grace Udo');
        $this->lead = $this->verifiedUser('yinka@lagoslights.example', 'Yinka Hassan');

        foreach (['bisi' => 'can_work_floor', 'ola' => 'can_view', 'grace' => 'can_work_floor', 'yinka' => 'can_work_floor'] as $who => $level) {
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
        self::assertNull($request['closed']);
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
    public function doneClosesARequestAndRecordsWhoClosedItAndWhen(): void
    {
        $id = $this->takenBy($this->bisi);

        $this->post('/requests/' . $id . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $request = $this->floorRequests()[0];
        $closed = Type\shape(['outcome' => Type\string(), 'by' => Type\mixed(), 'at' => Type\string(), 'reason' => Type\nullable(Type\string())])->coerce($request['closed']);
        self::assertSame(['done', ['name' => 'Bisi Waiter', 'you' => true], null], [$closed['outcome'], $closed['by'], $closed['reason']]);
        self::assertSame([false, false, false], [$request['canTake'], $request['canDone'], $request['canDecline']]);
    }

    #[Test]
    public function aDeclineClosesTheRequestWithItsReasonAndABlankReasonIsRefusedAndChangesNothing(): void
    {
        $id = $this->takenBy($this->bisi);

        $this->post('/requests/' . $id . '/declined', ['reason' => '   ']);
        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['reason'], Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($this->last()['violations'] ?? $this->last()['errors'] ?? []), static fn (array $one): string => $one['propertyPath']));
        $this->post('/requests/' . $id . '/declined', ['reason' => Str\repeat('x', 201)]);
        self::assertSame(422, $this->statusCode());
        self::assertNull($this->floorRequests()[0]['closed']);

        $this->post('/requests/' . $id . '/declined', ['reason' => '  No high chair left. Offered a booster cushion.  ']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->caller = $this->owner;
        $closed = Type\shape(['outcome' => Type\string(), 'by' => Type\shape(['name' => Type\string(), 'you' => Type\bool()]), 'reason' => Type\nullable(Type\string())], true)->coerce($this->floorRequests()[0]['closed']);
        self::assertSame(['declined', 'Bisi Waiter', false, 'No high chair left. Offered a booster cushion.'], [$closed['outcome'], $closed['by']['name'], $closed['by']['you'], $closed['reason']]);
    }

    /** @return iterable<string, array{string, string, bool, bool, bool}> who reads, who has it, then I'll do it, Done and Decline */
    public static function buttons(): iterable
    {
        yield 'service.work alone, nobody on it' => ['bisi', 'nobody', true, false, true];
        yield 'service.work alone, somebody else on it' => ['bisi', 'grace', false, false, false];
        yield 'the person who took it' => ['grace', 'grace', false, true, true];
        yield 'service.manage, nobody on it' => ['owner', 'nobody', true, true, true];
        yield 'service.manage, somebody else on it' => ['owner', 'grace', false, true, true];
    }

    #[Test]
    #[DataProvider('buttons')]
    public function eachPersonIsOfferedTheButtonsTheApiLetsThemPress(string $reader, string $owner, bool $take, bool $done, bool $decline): void
    {
        $id = 'nobody' === $owner ? $this->add('table') : $this->takenBy($this->grace);
        $this->caller = $this->who($reader);

        $request = $this->floorRequests()[0];
        self::assertSame($id, $request['id']);
        self::assertSame([$take, $done, $decline], [$request['canTake'], $request['canDone'], $request['canDecline']]);
    }

    #[Test]
    public function aMomentOffersDoneAndDeclineToTheFloorLeadAndNoButtonToAnyoneElse(): void
    {
        $this->makeFloorLead();
        $this->add('moment');

        foreach (['yinka' => true, 'owner' => false, 'bisi' => false] as $reader => $offered) {
            $this->caller = $this->who($reader);
            $moment = $this->floorRequests()[0];
            self::assertSame([false, $offered, $offered], [$moment['canTake'], $moment['canDone'], $moment['canDecline']], $reader);
        }
    }

    #[Test]
    public function aMomentIsClosedByTheFloorLeadAndRefusedToAnyoneElseEvenWithServiceManage(): void
    {
        $this->makeFloorLead();
        $id = $this->add('moment');

        foreach ([$this->owner, $this->bisi] as $caller) {
            $this->caller = $caller;
            $this->post('/requests/' . $id . '/done');
            $this->assertRefused(403, ErrorCode::Forbidden->type());
            $this->post('/requests/' . $id . '/declined', ['reason' => 'Not tonight']);
            $this->assertRefused(403, ErrorCode::Forbidden->type());
        }
        self::assertNull($this->floorRequests()[0]['closed']);

        $this->caller = $this->lead;
        $this->post('/requests/' . $id . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('Yinka Hassan', Type\shape(['by' => Type\shape(['name' => Type\string()], true)], true)->coerce($this->floorRequests()[0]['closed'])['by']['name']);
    }

    #[Test]
    public function withNobodyLeadingTheFloorAMomentOffersDoneAndDeclineToServiceManageAndNoButtonToServiceWorkAlone(): void
    {
        $this->add('moment');

        foreach (['owner' => true, 'bisi' => false] as $reader => $offered) {
            $this->caller = $this->who($reader);
            $moment = $this->floorRequests()[0];
            self::assertSame([false, $offered, $offered], [$moment['canTake'], $moment['canDone'], $moment['canDecline']], $reader);
        }
    }

    #[Test]
    public function withNobodyLeadingTheFloorServiceManageMarksAMomentDoneAndServiceWorkAloneIsRefused(): void
    {
        $id = $this->add('moment');

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/done');
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertSame('Nobody leads the floor, so a moment is closed by somebody who manages service.', $this->last()['detail'] ?? null);
        $this->post('/requests/' . $id . '/declined', ['reason' => 'Not tonight']);
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertNull($this->floorRequests()[0]['closed']);

        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $closed = Type\shape(['outcome' => Type\string(), 'by' => Type\mixed(), 'at' => Type\string(), 'reason' => Type\nullable(Type\string())])->coerce($this->floorRequests()[0]['closed']);
        self::assertSame(['done', ['name' => 'Ifeoma Nduka', 'you' => true], null], [$closed['outcome'], $closed['by'], $closed['reason']]);
        self::assertNotSame('', $closed['at']);
    }

    #[Test]
    public function withNobodyLeadingTheFloorServiceManageDeclinesAMomentWithItsReason(): void
    {
        $id = $this->add('moment');

        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/declined', ['reason' => 'The band has packed up']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->caller = $this->bisi;
        $closed = Type\shape(['outcome' => Type\string(), 'by' => Type\shape(['name' => Type\string(), 'you' => Type\bool()]), 'reason' => Type\nullable(Type\string())], true)->coerce($this->floorRequests()[0]['closed']);
        self::assertSame(['declined', false, 'The band has packed up'], [$closed['outcome'], $closed['by']['you'], $closed['reason']]);
    }

    #[Test]
    public function onceAFloorLeadIsSetAnOpenMomentIsTheirsAloneAgainAndServiceManageIsRefused(): void
    {
        $id = $this->add('moment');
        $this->caller = $this->owner;
        self::assertTrue($this->floorRequests()[0]['canDone']);

        $this->makeFloorLead();

        $moment = $this->floorRequests()[0];
        self::assertSame([false, false, false], [$moment['canTake'], $moment['canDone'], $moment['canDecline']]);
        $this->post('/requests/' . $id . '/done');
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertSame('A moment is the floor lead’s, and only they close it.', $this->last()['detail'] ?? null);
        $this->post('/requests/' . $id . '/declined', ['reason' => 'Not tonight']);
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertNull($this->floorRequests()[0]['closed']);
    }

    #[Test]
    public function aRequestSomebodyElseHasTakenIsClosedWithServiceManageAndRefusedWithServiceWorkAlone(): void
    {
        $id = $this->takenBy($this->grace);

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/done');
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertSame('Somebody else has this request. Ask them or the floor lead.', $this->last()['detail'] ?? null);
        $this->post('/requests/' . $id . '/declined', ['reason' => 'Out of stock']);
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertNull($this->floorRequests()[0]['closed']);

        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/declined', ['reason' => 'Out of stock']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('declined', Type\shape(['outcome' => Type\string()], true)->coerce($this->floorRequests()[0]['closed'])['outcome']);
    }

    #[Test]
    public function doneOnARequestNobodyHasTakenNeedsServiceManageWhileAnyoneWorkingTheFloorDeclinesIt(): void
    {
        $first = $this->add('table');
        $second = $this->add('other');

        $this->caller = $this->bisi;
        $this->post('/requests/' . $first . '/done');
        $this->assertRefused(403, ErrorCode::Forbidden->type());
        self::assertSame('Nobody has taken this request. Take it first, or ask somebody who manages service to mark it done.', $this->last()['detail'] ?? null);
        $this->post('/requests/' . $second . '/declined', ['reason' => 'The kitchen has closed']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->caller = $this->owner;
        $this->post('/requests/' . $first . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function theFirstCloseWinsAndASecondIsRefusedWithA409WhileTheRaceItselfRestsOnTheLockAndRefreshInClose(): void
    {
        $id = $this->takenBy($this->bisi);

        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $first = $this->floorRequests()[0]['closed'];

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/declined', ['reason' => 'Too late']);
        $this->assertRefused(409, ErrorCode::RequestNotClosed->type());
        $this->post('/requests/' . $id . '/done');
        $this->assertRefused(409, ErrorCode::RequestNotClosed->type());
        $this->caller = $this->owner;
        self::assertSame($first, $this->floorRequests()[0]['closed']);
    }

    /** @param array<string, string> $body */
    #[Test]
    #[TestWith([false, 'done', []])]
    #[TestWith([false, 'declined', ['reason' => 'No high chair left.']])]
    #[TestWith([true, 'done', []])]
    public function takingAClosedRequestIsRefusedAsClosedAndKeepsTheFirstClose(bool $takenFirst, string $close, array $body): void
    {
        $id = $takenFirst ? $this->takenBy($this->owner) : $this->add('table');
        $this->caller = $this->owner;
        $this->post('/requests/' . $id . '/' . $close, $body);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $before = $this->floorRequests()[0];

        $this->caller = $this->bisi;
        $this->post('/requests/' . $id . '/taken');
        $this->assertRefused(409, ErrorCode::RequestAlreadyClosed->type());

        $this->caller = $this->owner;
        self::assertSame($before, $this->floorRequests()[0]);
    }

    #[Test]
    public function closingARequestTellsEveryOtherDeviceOnTheServiceTopic(): void
    {
        $hub = self::service(RecordingHub::class);
        $first = $this->takenBy($this->bisi);
        $second = $this->add('other');

        foreach ([['/requests/' . $first . '/done', null], ['/requests/' . $second . '/declined', ['reason' => 'No more bread']]] as [$path, $body]) {
            $hub->published = [];
            $this->caller = $this->bisi;
            $this->post($path, $body);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
            self::assertSame([['requests' => true]], $this->toldOnService($hub));
        }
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
        $this->post('/requests/' . $id . '/done');
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
        $this->post('/requests/' . $id . '/declined', ['reason' => 'No']);
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
    }

    private function add(string $kind): string
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => $kind, 'words' => 'Happy birthday song']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['id']);
    }

    private function takenBy(User $taker): string
    {
        $id = $this->add('table');
        $this->caller = $taker;
        $this->post('/requests/' . $id . '/taken');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function who(string $name): User
    {
        return match ($name) {
            'bisi' => $this->bisi,
            'grace' => $this->grace,
            'yinka' => $this->lead,
            default => $this->owner,
        };
    }

    private function makeFloorLead(): void
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(StaffRoster::class)->add($event, new StaffDetails('Yinka Hassan', null, 'yinka@lagoslights.example'), null, null, $owner, allowShared: false)->setFloorLead(true);
        self::em()->flush();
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
