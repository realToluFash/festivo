<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Service\GuestRequests;
use App\Domain\Service\RunOuts;
use App\Domain\Service\ServiceTaps;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Domain\User\AccountDeletion\AccountDeleter;
use App\Domain\User\AccountDeletion\AccountRemover;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\SeatingSection;
use App\Entity\ServiceTap;
use App\Entity\StaffMember;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\StationKind;
use App\Http\Access\Grants;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use DateTimeImmutable;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\RateLimiter\Storage\InMemoryStorage;
use Symfony\Component\Uid\NilUuid;
use Symfony\Component\Uid\Uuid;

/** sc-4028: every service write carries a key and what its tap saw; a key sent again changes nothing, and a step that no longer fits is refused with a name. */
final class ServiceTapsTest extends ServiceTestCase
{
    private const string LEAD = 'Ifeoma Nduka';

    #[Test]
    public function aWriteWithNoKeyOrNothingExpectedIsRefusedWith400AndChangesNothing(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $path = $this->path('/trays/' . self::id($tray) . '/marks');
        $body = ['plateId' => $plate, 'item' => 'plantain', 'mark' => 'on'];

        $this->raw('PUT', $path, [...$body, 'expected' => ['plates' => [$plate => 'dishing']]]);
        $this->assertRefused(400, ErrorCode::IdempotencyKeyRequired->type());

        $this->raw('PUT', $path, $body, self::key());
        $this->assertRefused(400, ErrorCode::ExpectedRequired->type());

        $this->raw('POST', $this->path('/trays/' . self::id($tray) . '/check'), ['expected' => null], self::key());
        $this->assertRefused(400, ErrorCode::ExpectedRequired->type());

        self::assertSame([], Vec\filter_nulls(Vec\map(self::marksOf(self::trayOf($this->read(), self::id($tray))), static fn (array $one): mixed => $one['mark'] ?? null)), 'nothing was marked');
    }

    #[Test]
    public function aKeySentAgainGetsTheFirstAnswerAndChangesNothingAndOnAnotherRequestIs422(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->markAll($tray, 'on');
        $key = self::key();
        $check = $this->path('/trays/' . self::id($tray) . '/check');
        $saw = ['expected' => ['plates' => [$plate => 'dishing']]];

        $first = $this->raw('POST', $check, $saw, $key);
        self::assertSame(200, $this->statusCode(), Json\encode($first));
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/trays/' . self::id($tray) . '/take-to-table');
        self::assertSame('onItsWay', $this->orderOf('Adaeze Obi')['stage']);

        $again = $this->raw('POST', $check, $saw, $key);
        self::assertSame(200, $this->statusCode());
        self::assertSame($first, $again, 'the first answer, as it was');
        self::assertSame('onItsWay', $this->orderOf('Adaeze Obi')['stage'], 'and nothing changed');

        $this->raw('POST', $check, ['expected' => ['plates' => [$plate => 'checked']]], $key);
        $this->assertRefused(422, ErrorCode::IdempotencyKeyReused->type());
    }

    #[Test]
    public function keysOlderThanTwentyFourHoursAreDeletedEveryHourAndTheRestKept(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->mark($tray, $plate, 'plantain', 'on');
        self::em()->getConnection()->executeStatement("UPDATE service_taps SET made_at = NOW() - INTERVAL '25 hours'");
        $this->mark($tray, $plate, 'plantain', 'notOn');

        $tester = new CommandTester(new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find('app:service-taps:expire'));
        $tester->execute(['--dry-run' => true]);
        self::assertStringContainsString('Would delete 1 service tap keys.', $tester->getDisplay());
        $tester->execute([]);
        $tester->assertCommandIsSuccessful();

        self::assertSame([true], self::em()->getConnection()->fetchFirstColumn("SELECT made_at > NOW() - INTERVAL '1 hour' FROM service_taps"), 'the 25-hour-old key is gone, the fresh one kept');
    }

    #[Test]
    public function aRefusalIsTheFirstAnswerToItsKeyToo(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $key = self::key();
        $tick = $this->path('/trays/' . self::id($tray) . '/plates/' . $plate . '/served');

        $this->raw('POST', $tick, ['expected' => ['plates' => [$plate => 'onItsWay']]], $key);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        $this->toTheTable($tray);

        $this->raw('POST', $tick, ['expected' => ['plates' => [$plate => 'onItsWay']]], $key);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame('onItsWay', $this->orderOf('Adaeze Obi')['stage'], 'the second send changed nothing');
    }

    #[Test]
    public function aTickWhosePlateWasSentBackIsRefusedWithItsStageNowAndWhoMovedIt(): void
    {
        $tray = $this->trayAtDishing();
        $this->toTheTable($tray);
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'wrongDish']);

        $this->post('/trays/' . self::id($tray) . '/plates/' . $plate . '/served', ['expected' => ['plates' => [$plate => 'onItsWay']]]);

        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['plateId' => $plate, 'guestId' => $this->guests['Adaeze Obi']->getId()->toRfc4122(), 'table' => $this->tableKey(), 'stage' => 'toServe', 'onTray' => false, 'by' => self::LEAD]], $this->last()['changed']);
        self::assertSame('toServe', $this->orderOf('Adaeze Obi')['stage']);
    }

    #[Test]
    public function aKeptSendBackOfAPlateAlreadySentBackIsRefusedWithItsStageNowAndNoTrayAsked(): void
    {
        $tray = $this->trayAtDishing();
        $this->toTheTable($tray);
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->post('/trays/' . self::id($tray) . '/plates/' . $plate . '/served');
        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'wrongDish']);

        $this->post('/plates/' . $plate . '/sent-back', ['reason' => 'notRight', 'expected' => ['plates' => [$plate => 'served']]]);

        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['plateId' => $plate, 'guestId' => $this->guests['Adaeze Obi']->getId()->toRfc4122(), 'table' => $this->tableKey(), 'stage' => 'toServe', 'onTray' => null, 'by' => self::LEAD]], $this->last()['changed']);
    }

    #[Test]
    public function aKeptCheckAfterThePlateWasTakenOffIsRefusedNamingThePlateOffTheTray(): void
    {
        $tray = $this->trayAtDishing('Adaeze Obi', 'Bola Ade');
        $this->markAll($tray, 'on');
        [$adaeze, $bola] = Type\vec(Type\string())->coerce($tray['plates']);
        $saw = ['plates' => [$adaeze => 'dishing', $bola => 'dishing']];
        $this->takeOff(self::id($tray), $adaeze);

        $this->post('/trays/' . self::id($tray) . '/check', ['expected' => $saw]);

        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        $changed = Type\vec(Type\mixed_dict())->coerce($this->last()['changed']);
        self::assertSame([[$adaeze, 'toServe', false, self::LEAD]], Vec\map($changed, static fn (array $one): array => [$one['plateId'], $one['stage'], $one['onTray'], $one['by']]));
        self::assertSame('dishing', $this->orderOf('Bola Ade')['stage'], 'the check was not made, though the plate left on it could take it');
    }

    #[Test]
    public function aKeptTakeToTheTableAfterTheCheckWasUndoneIsRefused(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->markAll($tray, 'on');
        $this->post('/trays/' . self::id($tray) . '/check');
        $this->post('/undo', ['subject' => self::id($tray)]);
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));

        $this->post('/trays/' . self::id($tray) . '/take-to-table', ['expected' => ['plates' => [$plate => 'checked']]]);

        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([[$plate, 'dishing', true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->last()['changed']), static fn (array $one): array => [$one['plateId'], $one['stage'], $one['onTray']]));
    }

    #[Test]
    public function aStationsPreparingAfterAnotherDishersIsRefusedWithTheItemsStateAndTheirName(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('plantain', 'preparing', 10);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->put('/course/' . $this->courseId() . '/items', ['item' => 'plantain', 'state' => 'preparing', 'readyIn' => 5, 'expected' => ['item' => 'ready']]);

        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['item' => 'plantain', 'state' => 'preparing', 'by' => self::LEAD]], $this->last()['changed']);
    }

    #[Test]
    public function theTraysWaiterAndWhoChangedAnItemAreNamedAsTheRosterHasThem(): void
    {
        $this->ownerOnTheRosterAs('Ifeoma Adaobi Nduka');
        $tray = $this->trayAtDishing();
        $this->itemState('plantain', 'preparing', 10);

        self::assertSame('Ifeoma Adaobi Nduka', Type\mixed_dict()->coerce(self::trayOf($this->read(), self::id($tray))['waiter'])['name']);

        $this->put('/course/' . $this->courseId() . '/items', ['item' => 'plantain', 'state' => 'ready', 'readyIn' => null, 'expected' => ['item' => 'ready']]);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame([['item' => 'plantain', 'state' => 'preparing', 'by' => 'Ifeoma Adaobi Nduka']], $this->last()['changed']);
    }

    #[Test]
    public function aKeptTapOnATrayThatIsSomebodyElsesIsTrayNotYoursNamingThem(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->caller = $this->waiterOnTheSection();

        $this->put('/trays/' . self::id($tray) . '/marks', ['plateId' => $plate, 'item' => 'plantain', 'mark' => 'on', 'expected' => ['plates' => [$plate => 'dishing']]]);

        $this->assertRefused(403, ErrorCode::TrayNotYours->type());
        self::assertSame(self::LEAD, Type\mixed_dict()->coerce($this->last()['waiter'])['name']);
    }

    #[Test]
    public function trayNotYoursNamesTheWaiterAsTheRosterHasThem(): void
    {
        $this->ownerOnTheRosterAs('Ifeoma Adaobi Nduka');
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->caller = $this->waiterOnTheSection();

        $this->put('/trays/' . self::id($tray) . '/marks', ['plateId' => $plate, 'item' => 'plantain', 'mark' => 'on', 'expected' => ['plates' => [$plate => 'dishing']]]);

        $this->assertRefused(403, ErrorCode::TrayNotYours->type());
        self::assertSame('Ifeoma Adaobi Nduka', Type\mixed_dict()->coerce($this->last()['waiter'])['name']);
        self::assertStringContainsString('Ifeoma Adaobi Nduka', Type\string()->coerce($this->last()['detail'] ?? $this->last()['title'] ?? ''));
    }

    #[Test]
    public function aTapSentAgainOnceTheLeadsAccountIsDeletedGetsTheSameAnswerFromAFormerMember(): void
    {
        $roster = 'Ifeoma Adaobi Nduka';
        $lead = $this->owner->getId()->toRfc4122();
        $this->ownerOnTheRosterAs($roster);
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $bisi = $this->waiterOnTheSection();
        $mark = $this->path('/trays/' . self::id($tray) . '/marks');
        $on = ['plateId' => $plate, 'item' => 'plantain', 'mark' => 'on', 'expected' => ['plates' => [$plate => 'dishing']]];
        [$refusedKey, $changedKey, $answeredKey] = [self::key(), self::key(), self::key()];
        $this->caller = $bisi;
        $refused = $this->raw('PUT', $mark, $on, $refusedKey);
        $this->assertRefused(403, ErrorCode::TrayNotYours->type());
        $this->caller = $this->owner;
        $this->post('/trays/' . self::id($tray) . '/pause', ['waiter' => $lead]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/trays/' . self::id($tray) . '/give', ['to' => $bisi->getId()->toRfc4122(), 'waiter' => $lead]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->caller = $bisi;
        $stale = [...$on, 'expected' => ['plates' => [$plate => 'checked']]];
        $changed = $this->raw('PUT', $mark, $stale, $changedKey);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        $answered = $this->raw('PUT', $mark, $on, $answeredKey);
        self::assertSame(200, $this->statusCode(), Json\encode($answered));

        foreach ([$refused, $answered] as $first) {
            self::assertStringContainsString($roster, Json\encode($first));
            self::assertStringContainsString($lead, Json\encode($first));
        }

        $db = self::em()->getConnection();
        $steps = $db->fetchFirstColumn('SELECT id FROM service_steps ORDER BY id');
        $clocks = $db->fetchAllAssociative('SELECT id, made_at, status FROM service_taps WHERE by_id = :bisi ORDER BY id', ['bisi' => $bisi->getId()->toRfc4122()]);
        $this->forgetOwner();

        foreach ([$roster, self::LEAD, $lead] as $who) {
            self::assertSame(0, $db->fetchOne('SELECT COUNT(*) FROM service_taps WHERE COALESCE(answer, refused)::jsonb::text LIKE :who', ['who' => '%' . $who . '%']), $who . ' is in no kept answer');
        }

        self::assertSame($clocks, $db->fetchAllAssociative('SELECT id, made_at, status FROM service_taps WHERE by_id = :bisi ORDER BY id', ['bisi' => $bisi->getId()->toRfc4122()]));

        $refusedAgain = $this->raw('PUT', $mark, $on, $refusedKey);
        $this->assertRefused(403, ErrorCode::TrayNotYours->type());
        self::assertSame('Former member', Type\mixed_dict()->coerce($refusedAgain['waiter'])['name']);
        self::assertStringContainsString('Former member', Type\string()->coerce($refusedAgain['detail'] ?? $refusedAgain['title'] ?? ''));
        $changedAgain = $this->raw('PUT', $mark, $stale, $changedKey);
        $this->assertRefused(409, ErrorCode::ServiceChanged->type());
        self::assertSame(self::renamed($changed, [$roster => 'Former member', Type\string()->coerce($changed['correlationId']) => Type\string()->coerce($changedAgain['correlationId'])]), $changedAgain);
        $answeredAgain = $this->raw('PUT', $mark, $on, $answeredKey);
        self::assertSame(200, $this->statusCode());
        self::assertSame(self::renamed($answered, [$roster => 'Former member', $lead => new NilUuid()->toRfc4122()]), $answeredAgain, 'the same answer but for who');
        self::assertSame($steps, $db->fetchFirstColumn('SELECT id FROM service_steps ORDER BY id'), 'nothing is done twice');
    }

    #[Test]
    public function anEntryLinkedByAccountAloneIsInNoKeptAnswerOnceItsAccountIsAcceptedThenRemoved(): void
    {
        $bisi = $this->waiterOnTheSection();
        $entry = $this->joinedByCode('Ify at the door');
        $this->caller = $bisi;
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->mark($tray, $plate, 'plantain', 'on');
        self::assertSame(1, $this->tapsHolding($entry));
        self::assertSame(1, $this->tapsHolding('Ify at the door'));
        $this->renamedOnTheRoster($entry, 'Ifeoma of the door');
        $this->mark($tray, $plate, 'jollof rice', 'on');

        self::em()->clear();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::em()->wrapInTransaction(static fn () => self::service(AccountDeleter::class)->closeAgain($owner, new DateTimeImmutable('2027-03-06T19:00:00Z')));
        self::em()->clear();
        $unlinked = self::em()->find(StaffMember::class, Uuid::fromString($entry)) ?? self::fail('no entry');
        self::assertNull($unlinked->getAccount());
        $this->mark($tray, $plate, 'plantain', 'bringAfter');
        self::assertSame(3, $this->tapsHolding($entry), 'an answer given after acceptance names them too');
        $this->renamedOnTheRoster($entry, 'Ifeoma N');
        self::em()->getConnection()->executeStatement('UPDATE events SET deleted_at = :now', ['now' => '2027-03-06 19:00:00']);
        $this->forgetOwner();

        foreach (['Ify at the door', 'Ifeoma of the door', self::LEAD, $this->owner->getId()->toRfc4122()] as $who) {
            self::assertSame(0, $this->tapsHolding($who), $who . ' is in no kept answer');
        }

        self::assertSame(3, $this->tapsHolding($bisi->getName()), 'a colleague stays named');
    }

    #[Test]
    public function whatADeletedAccountDidReadsAsAFormerMembersAndIsUndoneOnlyWithServiceManage(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->mark($tray, $plate, 'plantain', 'on');
        $this->itemState('jollof rice', 'runOut');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->post('/requests', ['table' => $this->tableKey(), 'seat' => null, 'kind' => 'table', 'words' => 'More napkins']);
        $request = Type\string()->coerce($this->last()['id']);
        $this->post('/requests/' . $request . '/declined', ['reason' => 'None left']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $bisi = $this->waiterOnTheSection();
        $this->forgetOwner();
        $this->caller = $bisi;

        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $course = self::em()->find(MenuCourse::class, $this->courseId()) ?? self::fail('no course');
        $runOut = Type\mixed_dict()->coerce(self::service(RunOuts::class)->panel($course, 'jollof rice')['runOut']);
        self::assertSame('Former member', Type\mixed_dict()->coerce($runOut['by'])['name']);
        $closed = self::service(GuestRequests::class)->of($event, Grants::only([]), self::em()->find(User::class, $bisi->getId()) ?? self::fail('no waiter'))[0]['closed'];
        self::assertSame(['name' => 'Former member', 'you' => false], $closed['by'] ?? null);

        $this->post('/undo', ['subject' => $plate]);
        $this->assertRefused(403, ErrorCode::PermissionRequired->type());
        self::em()->getConnection()->executeStatement('UPDATE events SET service_attribution_erased_at = NOW()');
        self::em()->clear();
        $this->post('/undo', ['subject' => $plate]);
        self::assertSame(204, $this->statusCode(), 'once nobody is named it may be their own');
    }

    #[Test]
    public function aKeptUndoLandingAfterTwoMinutesIsTooLate(): void
    {
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $this->mark($tray, $plate, 'plantain', 'on');
        self::mockTime(new DateTimeImmutable('2027-03-06T19:02:01Z'));

        $this->post('/undo', ['subject' => $plate, 'expected' => ['plates' => [$plate => 'dishing']]]);

        $this->assertRefused(409, ErrorCode::UndoExpired->type());
    }

    #[Test]
    public function tooManyTapsAreRefusedWith429AndRetryAfter(): void
    {
        $limiter = new RateLimiterFactory(['id' => 'service_tap', 'policy' => 'token_bucket', 'limit' => 60, 'rate' => ['interval' => '30 seconds', 'amount' => 60]], new InMemoryStorage());
        self::getContainer()->set('limiter.service_tap', $limiter);
        $tray = $this->trayAtDishing();
        $plate = Type\string()->coerce($tray['plates'][0]);
        $limiter->create($this->owner->getId()->toRfc4122())->consume(60);

        $this->put('/trays/' . self::id($tray) . '/marks', ['plateId' => $plate, 'item' => 'plantain', 'mark' => 'on']);

        $this->assertRefused(429, ErrorCode::TooManyAttempts->type());
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
    }

    #[Test]
    public function aKeptPlanRefusalIsReplayedWithItsPlanStillToWord(): void
    {
        $taps = self::service(ServiceTaps::class);
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $sent = IdempotencyKey::sent(Request::create('/tap', 'POST', server: self::key()), ServiceTap::KEY_MAXIMUM, 'service.idempotency_key_required');
        $replay = null;

        foreach ([static fn (): never => throw ApiException::planRequired(PlanFeature::GuestDataDeletion, Plan::Agency), static fn (): never => self::fail('the second send runs nothing')] as $write) {
            try {
                $taps->once($event, $owner, $sent, $write);
            } catch (ApiException $refusal) {
                $replay = $refusal;
            }
        }

        self::assertEquals(['{plan}' => Plan::Agency->name()], $replay?->parameters, 'the plan is kept as its key, not as {} from json_encode');
    }

    /** @return array<array-key, mixed> */
    private function trayAtDishing(string ...$names): array
    {
        $names = [] === $names ? ['Adaeze Obi'] : $names;
        $this->arrive(...$names);
        $this->fire();

        return $this->startTray();
    }

    /** @param array<array-key, mixed> $tray */
    private function mark(array $tray, string $plateId, string $item, string $mark): void
    {
        $this->put('/trays/' . self::id($tray) . '/marks', ['plateId' => $plateId, 'item' => $item, 'mark' => $mark]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function ownerOnTheRosterAs(string $name): void
    {
        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $this->owner->getId()]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, 'owner@ire.events'), null, null, $owner, allowShared: true);
        self::em()->flush();
    }

    /** As JoinCodeShift leaves somebody with no verified number: on the roster with no contact, linked by account alone. */
    private function joinedByCode(string $name): string
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $entry = self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, null), null, null, $owner, allowShared: true);
        $entry->linkAccount($owner);
        $entry->setStation(self::em()->getRepository(StaffStation::class)->findOneBy(['event' => $event, 'kind' => StationKind::Section]));
        self::em()->flush();

        return $entry->getId()->toRfc4122();
    }

    private function renamedOnTheRoster(string $entry, string $name): void
    {
        self::em()->clear();
        (self::em()->find(StaffMember::class, Uuid::fromString($entry)) ?? self::fail('no entry'))->rename($name);
        self::em()->flush();
    }

    private function tapsHolding(string $who): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM service_taps WHERE COALESCE(answer, refused)::jsonb::text LIKE :who', ['who' => '%"' . $who . '"%']));
    }

    private function forgetOwner(): void
    {
        self::em()->clear();
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::em()->wrapInTransaction(static fn () => self::service(AccountRemover::class)->erase($owner));
        self::em()->clear();
    }

    private function waiterOnTheSection(): User
    {
        $bisi = $this->account('bisi@lagoslights.example', 'Bisi Waiter');

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $bisi]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $this->section->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($bisi->getName(), null, 'bisi@lagoslights.example'), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => 'bisi@lagoslights.example', 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return $bisi;
    }

    /**
     * @param array<array-key, mixed> $answer
     * @param array<string, string>   $instead
     *
     * @return array<array-key, mixed>
     */
    private static function renamed(array $answer, array $instead): array
    {
        return Json\typed(Str\replace_every(Json\encode($answer), $instead), Type\mixed_dict());
    }

    private function path(string $path): string
    {
        return '/api/events/' . $this->event->getId()->toRfc4122() . '/service' . $path;
    }

    /** @return array{HTTP_IDEMPOTENCY_KEY: string} */
    private static function key(): array
    {
        return ['HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122()];
    }

    /** @param array<array-key, mixed> $tray */
    private static function id(array $tray): string
    {
        return Type\string()->coerce($tray['id']);
    }
}
