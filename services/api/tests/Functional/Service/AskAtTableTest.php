<?php

declare(strict_types=1);

namespace App\Tests\Functional\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Staff\Model\StaffDetails;
use App\Domain\Staff\StaffRoster;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuDish;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NeedKind;
use App\Enum\SectionColour;
use App\Enum\StationKind;
use App\Locale\NameNormaliser;
use App\Repository\EmailAddressRepository;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Fixtures\Service\AppliedPatch;
use App\Tests\Traits\StoresMealAnswers;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Mercure\Update;

/** sc-59426: when an item runs out, each guest is asked at their table, and their waiter records the answer. */
final class AskAtTableTest extends ServiceTestCase
{
    use StoresMealAnswers;

    private MenuDish $chicken;

    private MenuDish $fish;

    protected function setUp(): void
    {
        parent::setUp();
        $this->chicken = new MenuDish($this->course, null, 'Chicken', null, [], [], 0);
        $this->fish = new MenuDish($this->course, null, 'Grilled fish', null, ['fish'], [], 1);
        $dishes = [$this->chicken, $this->fish, new MenuDish($this->course, null, 'Beef', null, [], [], 2), new MenuDish($this->course, null, 'Suya', null, null, [], 3)];
        Iter\apply($dishes, static fn (object $row) => self::em()->persist($row));
        self::em()->flush();

        foreach (self::GUESTS as $name) {
            $this->picks($this->chicken->getId()->toRfc4122(), $this->guests[$name]);
        }
    }

    #[Test]
    public function askEachGuestAsksFlaggedGuestsTooStandsAndAsksALateArrivalAtOnceWithNoAlert(): void
    {
        $this->flag('Adaeze Obi', ['peanuts']);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $raised = $this->runOutAlert()['id'] ?? self::fail('no alert');
        self::assertSame(['covers' => 2], $this->panel('chicken')['ask']);

        $body = $this->ask('chicken');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(2, $body['asked'], 'a flagged guest is asked too');

        $panel = $this->panel('chicken');
        self::assertSame(['with' => null, 'ask' => true], Dict\select_keys(Type\mixed_dict()->coerce($panel['standing']), ['with', 'ask']));
        self::assertSame(['covers' => 0], $panel['ask']);
        self::assertSame(['chosen' => 0, 'asked' => 2], $panel['asking']);
        self::assertSame([true, true], Vec\map(Type\vec(Type\mixed_dict())->coerce($panel['waiting']), static fn (array $row): bool => \is_string($row['askedAt'])));
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'an asked guest still waits for a choice');
        self::assertTrue($this->orderOf('Bola Ade')['held'], 'and is held');

        $this->arrive('Chidi Eze');
        self::assertSame(['chicken'], $this->orderOf('Chidi Eze')['waitingForChoice']);
        $asked = Vec\map(Type\vec(Type\mixed_dict())->coerce($this->item('chicken')['asks']), static fn (array $one): array => [$one['guestId'], $one['ended']]);
        self::assertContains([$this->guests['Chidi Eze']->getId()->toRfc4122(), null], $asked, 'a late arrival is asked at once');
        self::assertSame($raised, $this->runOutAlert()['id'] ?? null, 'and raises no alert');
        self::assertSame(['chosen' => 0, 'asked' => 3], $this->item('chicken')['asking']);
        self::assertSame(0, Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM guest_requests')), 'an ask is not a request');
    }

    #[Test]
    public function askOneGuestAsksThemAloneLeavesNothingStandingAndIsRefusedTwice(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        self::assertSame(1, $this->ask('chicken', 'Bola Ade')['asked']);
        $panel = $this->panel('chicken');
        self::assertNull($panel['standing'], 'Ask {name} leaves nothing standing');
        self::assertSame(['covers' => 1], $panel['ask']);
        self::assertSame([['Adaeze Obi', false], ['Bola Ade', true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($panel['waiting']), static fn (array $row): array => [$row['name'], null !== $row['askedAt']]));

        $this->arrive('Chidi Eze');
        self::assertCount(1, Type\vec(Type\mixed_dict())->coerce($this->item('chicken')['asks']), 'Chidi, arriving after, is not asked');

        $this->ask('chicken', 'Bola Ade');
        self::assertSame(422, $this->statusCode(), 'asked already');
        $this->ask('chicken', 'Ese Ugo');
        self::assertSame(422, $this->statusCode(), 'not waiting');

        $this->ask('chicken');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(2, $this->last()['asked']);
        self::assertSame(['covers' => 0], $this->panel('chicken')['ask']);

        $this->ask('chicken');
        self::assertSame(0, $this->last()['asked'], 'with nobody to ask, it asks guests still to come');
    }

    #[Test]
    public function theAnswerAppliesAsChooseForDoesStoresWhoAndThatTheGuestChoseItAndEndsTheAsk(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');

        $this->answer('chicken', 'Bola Ade', 'beef');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $order = $this->orderOf('Bola Ade');
        self::assertSame([[], ['beef', 'jollof rice', 'plantain']], [$order['waitingForChoice'], self::itemKeys($order)]);
        self::assertSame([['item' => 'chicken', 'with' => 'beef', 'by' => $this->owner->getId()->toRfc4122(), 'byGuest' => true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($order['replacements']), static fn (array $one): array => Dict\select_keys($one, ['item', 'with', 'by', 'byGuest'])));
        self::assertSame(['chosen' => 1, 'asked' => 2], $this->panel('chicken')['asking']);
        self::assertSame([['Bola Ade', 'beef', true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['changed']), static fn (array $one): array => [$one['name'], $one['with'], $one['byGuest']]));
        self::assertNotNull($this->runOutAlert(), 'the alert stays while anyone asked is still to answer');
        self::assertSame(['answered'], Vec\filter_nulls(Vec\map(Type\vec(Type\mixed_dict())->coerce($this->item('chicken')['asks']), static fn (array $one): mixed => $one['ended'])));

        $this->answer('chicken', 'Adaeze Obi', null);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->runOutAlert(), 'the alert leaves on the last answer');
        self::assertNull($this->item('chicken')['asking'], 'and the count with it');
    }

    #[Test]
    public function aConflictingItemIsRefusedNamingNoFlagAndAnItemNotOfTheCourseRunOutOrOnThePlateWithA422(): void
    {
        $this->flag('Adaeze Obi', ['fish']);
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->itemState('suya', 'runOut');
        $this->ask('chicken');

        $this->answer('chicken', 'Adaeze Obi', 'grilled fish');
        $this->assertRefused(409, ErrorCode::ItemNotForGuest->type());
        self::assertStringNotContainsString('fish', Json\encode($this->last()), 'the refusal names no flag');

        foreach (['pounded yam' => 'not the course\'s', 'suya' => 'run out', 'jollof rice' => 'on the plate'] as $with => $why) {
            $this->answer('chicken', 'Adaeze Obi', $with);
            self::assertSame(422, $this->statusCode(), $why);
        }

        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'nothing changed');
    }

    #[Test]
    public function anAnswerReachesAnUncheckedPlateOnAStartedTray(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $tray = $this->startTray();
        $plate = Type\string()->coerce($this->orderOf('Adaeze Obi')['id']);
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken', 'Adaeze Obi');

        $this->answer('chicken', 'Adaeze Obi', 'grilled fish');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $onTray = self::trayOf($this->read(), Type\string()->coerce($tray['id']));
        self::assertContains([$plate, 'grilled fish'], Vec\map(self::marksOf($onTray), static fn (array $one): array => [$one['plateId'], $one['item']]));
    }

    #[Test]
    public function anAnswerReachesAnOwedItemToFollow(): void
    {
        $this->arrive('Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->put('/plates/' . Type\string()->coerce($this->orderOf('Bola Ade')['id']) . '/choice', ['choice' => 'whatsReadyNow']);
        $tray = $this->startTray();
        $this->toTheTable($tray);
        $this->post('/trays/' . Type\string()->coerce($tray['id']) . '/all-served');
        self::assertSame(['chicken'], $this->orderOf('Bola Ade')['waitingForChoice'], 'an owed item to follow waits too');
        $this->ask('chicken', 'Bola Ade');
        $this->answer('chicken', 'Bola Ade', 'beef');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['toFollow', ['beef']]], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Bola Ade')['owed']), static fn (array $one): array => [$one['owedReason'], self::itemKeys($one)]));

        $order = $this->orderOf('Bola Ade');
        $owed = Type\mixed_dict()->coerce(Type\vec(Type\mixed_dict())->coerce($order['owed'])[0]);
        self::assertSame([[$owed['id']]], Vec\map(Type\vec(Type\mixed_dict())->coerce($order['replacements']), static fn (array $one): mixed => $one['plates']), 'the answer changed the owed plate alone');
        $this->answer('chicken', 'Bola Ade', 'grilled fish');
        self::assertSame(200, $this->statusCode(), 'changed at To serve though the order is served ' . Json\encode($this->last()));
        self::assertSame([['grilled fish']], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Bola Ade')['owed']), self::itemKeys(...)));
    }

    #[Test]
    public function anAnswerIsChangedAtToServeRefusedFromDishingAndRefusedOnceTheLeadHasChosen(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        $this->answer('chicken', 'Bola Ade', 'beef');

        $this->answer('chicken', 'Adaeze Obi', 'grilled fish');
        self::assertSame(200, $this->statusCode(), 'changed at To serve ' . Json\encode($this->last()));
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')), 'the last answer stands');
        self::assertTrue(Type\mixed_dict()->coerce(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Adaeze Obi')['replacements'])[0])['byGuest']);

        $this->replace('chicken', null, 'Bola Ade');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->answer('chicken', 'Bola Ade', 'beef');
        self::assertSame(422, $this->statusCode(), 'the floor lead has chosen for Bola');
        self::assertSame(['jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'nothing changed');

        $this->startTray();
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        $this->assertRefused(409, ErrorCode::PlateStageInvalid->type());
        self::assertSame(['grilled fish', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')), 'nothing changed');
    }

    #[Test]
    public function aGuestNeitherAskedNorLastChoosingForThemselvesIsRefused(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $this->answer('chicken', 'Adaeze Obi', 'beef');
        self::assertSame(422, $this->statusCode(), 'waiting, but not asked');
        $this->replace('chicken', 'beef', 'Bola Ade');
        $this->answer('chicken', 'Bola Ade', 'grilled fish');
        self::assertSame(422, $this->statusCode(), 'chosen for by the lead');
        $this->answer('chicken', 'Chidi Eze', 'beef');
        self::assertSame(422, $this->statusCode(), 'never reached');
    }

    #[Test]
    public function aBulkChoiceLeavesAskedGuestsOutOfItsCountAndAsked(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken', 'Adaeze Obi');
        $this->ask('chicken');

        self::assertSame([['beef', 0]], Vec\map(Vec\filter(Type\vec(Type\mixed_dict())->coerce($this->panel('chicken')['choices']), static fn (array $one): bool => 'beef' === $one['key']), static fn (array $one): array => [$one['key'], $one['covers']]), 'asked guests are left out');
        self::assertSame(0, $this->replace('chicken', 'beef')['changed']);
        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice'], 'asked by Ask {name}, they stay asked');
        self::assertSame(['chicken'], $this->orderOf('Bola Ade')['waitingForChoice'], 'asked by Ask each guest, they stay asked');
        self::assertSame(['with' => 'beef', 'ask' => false], Dict\select_keys(Type\mixed_dict()->coerce($this->item('chicken')['standing']), ['with', 'ask']), 'it replaces the standing ask');

        $this->arrive('Dayo Ola');
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Dayo Ola')), 'for guests still to come');
        self::assertSame(['chosen' => 0, 'asked' => 3], $this->item('chicken')['asking']);
    }

    #[Test]
    public function theLeadChoosingForAnAskedGuestEndsTheAskAndLeavesThemOutOfTheCount(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chosen' => 0, 'asked' => 1], $this->panel('chicken')['asking'], 'a guest the lead chose for is not counted');
        self::assertSame(['leadChose', null], Vec\map(Type\vec(Type\mixed_dict())->coerce($this->item('chicken')['asks']), static fn (array $one): mixed => $one['ended']));
        self::assertFalse(Type\mixed_dict()->coerce(Type\vec(Type\mixed_dict())->coerce($this->orderOf('Adaeze Obi')['replacements'])[0])['byGuest']);
    }

    #[Test]
    public function theLeadChoosingAgainForAGuestWhoAnsweredLeavesThemOutOfTheCount(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        self::assertSame(['chosen' => 1, 'asked' => 2], $this->panel('chicken')['asking']);

        $this->replace('chicken', 'grilled fish', 'Adaeze Obi');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chosen' => 0, 'asked' => 1], $this->panel('chicken')['asking']);
        self::assertSame('leadChose', $this->askOf('Adaeze Obi')['ended']);
    }

    #[Test]
    public function aGuestWhoAnsweredAndWaitsAgainIsAskedAgainAtOnceWhileTheAskStands(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');
        $this->answer('chicken', 'Adaeze Obi', 'beef');

        self::mockTime(new DateTimeImmutable('2027-03-06T19:10:00Z'));
        $this->changePlate($this->fish);
        $this->changePlate($this->chicken);

        self::assertSame(['chicken'], $this->orderOf('Adaeze Obi')['waitingForChoice']);
        self::assertSame(['at' => '2027-03-06T19:10:00.000+00:00', 'endedAt' => null, 'ended' => null], Dict\select_keys($this->askOf('Adaeze Obi'), ['at', 'endedAt', 'ended']));
        self::assertSame(['chosen' => 0, 'asked' => 2], $this->panel('chicken')['asking'], 'asked twice, they count once');

        $this->answer('chicken', 'Adaeze Obi', 'beef');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chosen' => 1, 'asked' => 2], $this->panel('chicken')['asking']);
    }

    #[Test]
    public function aGuestWhoseAskEndedAndWhoWaitsAgainCanBeAskedByNameAndByAskEachGuest(): void
    {
        $this->arrive('Adaeze Obi');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken', 'Adaeze Obi');
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        $this->changePlate($this->fish);
        $this->changePlate($this->chicken);
        self::assertSame('answered', $this->askOf('Adaeze Obi')['ended'], 'with nothing standing, they are not asked yet');
        self::assertSame(['covers' => 1], $this->panel('chicken')['ask']);

        self::assertSame(1, $this->ask('chicken', 'Adaeze Obi')['asked'] ?? null, Json\encode($this->last()));
        self::assertNull($this->askOf('Adaeze Obi')['ended']);
        self::assertSame(['chosen' => 0, 'asked' => 1], $this->panel('chicken')['asking']);

        $this->replace('chicken', 'beef', 'Adaeze Obi');
        $this->changePlate($this->fish);
        $this->changePlate($this->chicken);
        self::assertSame(1, $this->ask('chicken')['asked'] ?? null, Json\encode($this->last()));
        self::assertNull($this->askOf('Adaeze Obi')['ended']);
        self::assertSame(['chosen' => 0, 'asked' => 1], $this->panel('chicken')['asking']);
    }

    #[Test]
    public function markAvailableAgainEndsEveryAskKeepsAnswersAndAnAnswerAfterIsRefused(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $this->ask('chicken');
        $this->answer('chicken', 'Bola Ade', 'beef');

        $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['chicken', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Adaeze Obi')), 'asked guests get the item back');
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'guests who answered keep their answer');
        $item = $this->item('chicken');
        self::assertSame([['available', true], ['answered', true]], Vec\map(Type\vec(Type\mixed_dict())->coerce($item['asks']), static fn (array $one): array => [$one['ended'], \is_string($one['endedAt'])]));
        self::assertNull($item['asking']);

        foreach (['Adaeze Obi', 'Bola Ade'] as $name) {
            $this->answer('chicken', $name, 'grilled fish');
            $this->assertRefused(409, ErrorCode::ItemNotRunOut->type());
        }

        $this->ask('chicken');
        $this->assertRefused(409, ErrorCode::ItemNotRunOut->type());

        self::mockTime(new DateTimeImmutable('2027-03-06T19:10:00Z'));
        $this->itemState('chicken', 'runOut');
        self::assertSame([], $this->item('chicken')['asks'], 'run out again starts over');
        self::assertSame([], $this->panel('chicken')['changed'], 'an answer in the earlier run-out is not listed');

        $this->answer('chicken', 'Bola Ade', 'grilled fish');
        self::assertSame(422, $this->statusCode(), 'an answer in the earlier run-out is final');
        self::assertSame(['beef', 'jollof rice', 'plantain'], self::itemKeys($this->orderOf('Bola Ade')), 'nothing changed');
    }

    #[Test]
    public function askingNeedsServiceManageAndAnAnswerIsATableWrite(): void
    {
        $bisi = $this->waiter('bisi@ire.events', 'Bisi Waiter', $this->section);
        $sectionB = new SeatingSection(self::em()->find(SeatingPlan::class, $this->plan->getId()) ?? self::fail('no plan'), 'Section B', NameNormaliser::key('Section B'), SectionColour::Purple, null);
        self::em()->persist($sectionB);
        self::em()->flush();
        $kemi = $this->waiter('kemi@ire.events', 'Kemi Waiter', $sectionB);
        $this->arrive('Adaeze Obi', 'Bola Ade');
        $this->fire();
        $this->itemState('chicken', 'runOut');

        $this->caller = $bisi;
        $this->ask('chicken');
        self::assertSame(403, $this->statusCode(), 'Ask each guest');
        $this->ask('chicken', 'Adaeze Obi');
        self::assertSame(403, $this->statusCode(), 'Ask {name}');

        $this->caller = $this->owner;
        $this->ask('chicken');

        $this->caller = $kemi;
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        $this->assertRefused(403, ErrorCode::TableNotYours->type());

        $this->caller = $bisi;
        $this->answer('chicken', 'Adaeze Obi', 'beef');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->answer('chicken', 'Adaeze Obi', 'grilled fish');
        self::assertSame(200, $this->statusCode(), 'their waiter changes it ' . Json\encode($this->last()));

        $this->caller = $this->account('other@elsewhere.events', 'Tunde Other');
        $this->ask('chicken');
        self::assertSame(404, $this->statusCode());
        $this->answer('chicken', 'Bola Ade', 'beef');
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aClientThatAppliesEachPatchHasWhatARefetchReturns(): void
    {
        $this->arrive('Adaeze Obi', 'Bola Ade', 'Chidi Eze');
        $this->fire();
        $this->itemState('chicken', 'runOut');
        $steps = [
            'Ask {name}' => fn () => $this->ask('chicken', 'Adaeze Obi'),
            'Ask each guest' => fn () => $this->ask('chicken'),
            'an answer' => fn () => $this->answer('chicken', 'Adaeze Obi', 'beef'),
            'an answer changed' => fn () => $this->answer('chicken', 'Adaeze Obi', null),
            'the lead chooses' => fn () => $this->replace('chicken', 'beef', 'Bola Ade'),
            'Mark available again' => fn () => $this->post('/course/' . $this->courseId() . '/items/available', ['item' => 'chicken', 'expected' => null]),
        ];

        foreach ($steps as $what => $step) {
            $before = $this->read();
            $hub = self::service(RecordingHub::class);
            $hub->published = [];

            $step();

            self::assertLessThan(300, $this->statusCode(), $what . ': ' . Json\encode($this->last()));
            $patched = $before;
            $patches = Vec\filter($hub->published, static fn (Update $update): bool => isset(Type\mixed_dict()->coerce(Json\decode($update->getData()))['patch']));
            self::assertNotSame([], $patches, $what . ' published nothing');

            foreach ($patches as $update) {
                $data = Type\mixed_dict()->coerce(Json\decode($update->getData()));
                $patched = AppliedPatch::to($patched, Type\vec(Type\shape(['op' => Type\string(), 'path' => Type\string(), 'value' => Type\optional(Type\mixed())]))->coerce($data['patch']));
            }

            self::em()->clear();
            $now = $this->read();
            unset($now['phase'], $patched['phase']);
            self::assertSame($now, $patched, $what);
        }
    }

    /** @return array<array-key, mixed> */
    private function ask(string $item, ?string $guest = null): array
    {
        return $this->post('/course/' . $this->courseId() . '/items/asks', ['item' => $item, 'guest' => null === $guest ? null : $this->guests[$guest]->getId()->toRfc4122(), 'expected' => null]);
    }

    /** @return array<array-key, mixed> */
    private function answer(string $item, string $guest, ?string $with): array
    {
        return $this->post('/course/' . $this->courseId() . '/items/answers', ['item' => $item, 'guest' => $this->guests[$guest]->getId()->toRfc4122(), 'with' => $with, 'expected' => null]);
    }

    /** @return array<array-key, mixed> */
    private function replace(string $item, ?string $with, ?string $guest = null): array
    {
        return $this->post('/course/' . $this->courseId() . '/items/replacements', ['item' => $item, 'with' => $with, 'guest' => null === $guest ? null : $this->guests[$guest]->getId()->toRfc4122(), 'expected' => null]);
    }

    /** @return array<array-key, mixed> */
    private function item(string $key): array
    {
        $items = Type\vec(Type\mixed_dict())->coerce($this->read()['items']);

        return Iter\search($items, static fn (array $item): bool => $item['key'] === $key) ?? self::fail('no item ' . $key);
    }

    /** @return array<array-key, mixed> */
    private function askOf(string $name): array
    {
        $id = $this->guests[$name]->getId()->toRfc4122();

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($this->item('chicken')['asks']), static fn (array $one): bool => $one['guestId'] === $id) ?? self::fail('not asked: ' . $name);
    }

    private function changePlate(MenuDish $dish): void
    {
        $body = $this->post('/requests', ['table' => $this->tableKey(), 'seat' => '1', 'kind' => 'plate', 'dish' => $dish->getId()->toRfc4122(), 'variant' => null, 'words' => 'Would like something else']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $this->post('/requests/' . Type\string()->coerce($body['id']) . '/done');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return array<array-key, mixed> */
    private function panel(string $item): array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/course/' . $this->courseId() . '/items/choices?item=' . \rawurlencode($item));
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return $body;
    }

    /** @return ?array<array-key, mixed> */
    private function runOutAlert(): ?array
    {
        $body = $this->as('GET', '/api/events/' . $this->event->getId()->toRfc4122() . '/service/how-its-going');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Iter\search(Type\vec(Type\mixed_dict())->coerce($body['alerts']), static fn (array $one): bool => 'runOut' === $one['kind']);
    }

    /** @param list<string> $allergens */
    private function flag(string $name, array $allergens): void
    {
        $by = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $guest = self::em()->find(Guest::class, $this->guests[$name]->getId()) ?? self::fail('no guest ' . $name);
        self::service(GuestNeedsRecord::class)->write($guest, new GuestNeeds([NeedKind::Allergen->value => $allergens], [], null), $by);
        self::em()->flush();
    }

    private function waiter(string $address, string $name, SeatingSection $on): User
    {
        $event = self::em()->find(Event::class, $this->event->getId()) ?? self::fail('no event');
        $section = self::em()->find(SeatingSection::class, $on->getId()) ?? self::fail('no section');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $station = self::em()->getRepository(StaffStation::class)->findOneBy(['section' => $section]) ?? new StaffStation($event, StationKind::Section, $section->getName(), NameNormaliser::key($section->getName()), $section, 0);
        self::em()->persist($station);
        self::service(StaffRoster::class)->add($event, new StaffDetails($name, null, $address), null, null, $owner, allowShared: true)->setStation($station);
        self::em()->flush();

        $user = $this->account($address, $name);

        foreach (self::service(EmailAddressRepository::class)->findBy(['user' => $user]) as $email) {
            $email->setVerifiedAt(new DateTimeImmutable('2027-03-01T00:00:00Z'));
        }

        self::em()->flush();
        $this->as('POST', '/api/events/' . $this->event->getId()->toRfc4122() . '/people', ['address' => $address, 'role' => 'can_work_floor']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return self::em()->find(User::class, $user->getId()) ?? self::fail('no ' . $name);
    }
}
