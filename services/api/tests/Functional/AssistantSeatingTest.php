<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Reference\GuestReferences;
use App\AI\Reference\NameSwap;
use App\AI\Reference\ReadableGuests;
use App\AI\Resource\Reading;
use App\AI\Resource\ResourceReader;
use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ToolScope;
use App\Domain\Guest\Model\PageReply;
use App\Domain\Guest\Reply\GuestAnswers;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Seating\Assistant\SeatProposer;
use App\Domain\Seating\GuestSeater;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\EventPerson;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\Membership;
use App\Entity\NotificationDelivery;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\EventRole;
use App\Enum\GuestReply;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The assistant's seat proposal in Seating (sc-3993): what it reads, when it is offered, what the server takes out, and Accept a table at a time. */
final class AssistantSeatingTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'seating-session';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->as($this->owner, 'POST', $this->plan(), ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode());
    }

    #[Test]
    public function theTwoResourcesDeclareSeatingReadAndAreLabelledInEachLanguage(): void
    {
        $this->addTable();
        $this->addTable();
        $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');

        foreach (['soirely://events/{eventId}/seating-plan', 'soirely://events/{eventId}/seating-plan/without-seat'] as $template) {
            self::assertSame('seating.read', $this->resolver($template)->declaration->permission->value, $template);
        }

        self::assertSame(["the seating plan: 2\u{00A0}tables", "2\u{00A0}guests without a seat"], $this->read($this->owner, 'en')['lookedAt']);
        self::assertSame(
            [self::trans('assistant.looked_at.seating_plan', ['count' => 2], 'fr'), self::trans('assistant.looked_at.without_seat', ['count' => 2], 'fr')],
            $this->read($this->owner, 'fr')['lookedAt'],
        );
    }

    #[Test]
    public function aHouseholdComingWithoutItsNamedGuestIsReadAsOnePartyLedByItsFirstNamedCompanion(): void
    {
        $this->addTable();
        $chief = $this->guest('Chief Okonkwo-Williams', [null, 'Ifeoma Okonkwo-Williams', 'Kamsi Okonkwo-Williams'], household: true);
        self::em()->clear();
        self::service(GuestAnswers::class)->answer(self::em()->find(Guest::class, $chief) ?? self::fail('no guest'), GuestReply::Coming, new PageReply([], null, [], false));
        self::em()->clear();

        $guests = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->read($this->owner, 'en')['data']['without']['guests']);

        self::assertSame([2, 0, 0], Vec\map($guests, static fn (array $one): int => Iter\count(Type\vec(Type\string())->coerce($one['companions']))));
        self::assertSame(Vec\map(Vec\slice($guests, 1), static fn (array $one): mixed => $one['ref']), $guests[0]['companions']);
    }

    #[Test]
    public function togetherAndApartNotesAndNeedCodesGoOnlyWithSeatingManage(): void
    {
        $this->addTable();
        $ada = $this->guest('Ada Obi', reply: 'coming', access: ['near_exit', 'wheelchair_space', 'step_free', 'hearing_loop'], diet: ['vegan']);
        $bola = $this->guest('Bola Ade', reply: 'coming');
        $this->note($ada, $bola, 'apart');
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $editor = $this->member('editor@ire.events', SeededRole::Member, EventRole::CanEdit);

        $owners = $this->read($this->owner, 'en')['data'];
        self::assertCount(1, Type\vec(Type\mixed())->coerce($owners['plan']['apart'] ?? null));
        $guests = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($owners['without']['guests']);
        self::assertSame(['near_exit', 'wheelchair_space'], $guests[0]['access']);

        foreach ([$owners, $this->read($editor, 'en')['data']] as $data) {
            foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($data['without']['guests']) as $guest) {
                self::assertArrayNotHasKey('allergies', $guest);
                self::assertArrayNotHasKey('diet', $guest);
            }
        }

        $viewers = $this->read($viewer, 'en')['data'];
        self::assertArrayNotHasKey('apart', $viewers['plan']);
        self::assertArrayNotHasKey('together', $viewers['plan']);

        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($viewers['without']['guests']) as $guest) {
            self::assertArrayNotHasKey('access', $guest);
        }
    }

    #[Test]
    public function theOrganisersGuestsCarryNeedKeysOnlyWithGuestsManage(): void
    {
        $this->guest('Ada Obi', reply: 'coming', access: ['near_exit'], diet: ['vegan']);
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $guests = fn (User $who): array => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(
            Type\dict(Type\string(), Type\mixed())->coerce($this->readUris($who, AssistantContext::Organiser, ['soirely://events/' . $this->eventId . '/guests'], 'en')['data'][0])['guests'],
        );

        self::assertSame([], Vec\filter(Vec\keys($guests($viewer)[0]), static fn (string $key): bool => Iter\contains(['allergies', 'diet', 'access'], $key)));
        self::assertSame(['access', 'allergies', 'diet'], Vec\sort(Vec\filter(Vec\keys($guests($this->owner)[0]), static fn (string $key): bool => Iter\contains(['allergies', 'diet', 'access'], $key))));
    }

    #[Test]
    public function pastWhatTheTurnMaySendTheFirstWholePartiesGoAsRowsWithTheirLabel(): void
    {
        $this->addTable();
        $this->guest('Ada Obi', reply: 'coming');
        $this->guest('Bola Ade', ['Tunde Ade'], reply: 'coming');
        $this->guest('Kemi Ade', ['Femi Ade'], reply: 'coming');
        $scope = new ToolScope($this->owner, $this->organisation->getId(), Uuid::fromString($this->eventId));
        $reading = new Reading(self::service(GuestReferences::class)->open($this->owner, $this->organisation->getId(), null), false, 'en');
        $reading->takeRows(Reading::ROWS - 4);

        $content = $this->resolver('soirely://events/{eventId}/seating-plan/without-seat')->read($scope, $reading, ['eventId' => Uuid::fromString($this->eventId)]);

        self::assertCount(3, Type\vec(Type\mixed())->coerce($content->data['guests']), 'the second party fits whole and the third does not');
        self::assertSame(5, $content->data['withoutSeat']);
        self::assertSame("3\u{00A0}of 5\u{00A0}guests without a seat", self::trans((string) $content->label, $content->parameters, 'en'));
    }

    #[Test]
    public function eachChipsAskIsOfferedOnlyWhileSomeoneCanBeSeated(): void
    {
        $this->addTable();
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);

        self::assertContains('propose_seats', $this->toolsListed($this->owner));
        self::assertNotContains('propose_seats', $this->toolsListed($viewer), 'Explains only without seating.manage');
        self::assertNotContains('propose_seats', $this->toolsListed($this->owner, 'organiser'));

        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat');
        self::assertSame(200, $this->statusCode());
        self::assertNotContains('propose_seats', $this->toolsListed($this->owner), 'Auto-seat by group has a proposal');
        $this->as($this->owner, 'POST', $this->plan() . '/auto-seat/discard');

        $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $ada, 'kind' => 'table', 'placeId' => $this->tableIds()[0]]);
        self::assertSame(200, $this->statusCode());
        self::assertNotContains('propose_seats', $this->toolsListed($this->owner), 'Nobody to seat');
    }

    #[Test]
    public function aProposeCallFromSomeoneWithoutSeatingManageIsRefusedWithNothingRunOrCharged(): void
    {
        $this->addTable();
        $this->guest('Ada Obi', reply: 'coming');
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $this->chat($viewer, '!tool get_event');
        $drafts = $this->draftsLeft();

        $body = $this->callTool($viewer, 'scripted_call_1', ['eventId' => $this->eventId, 'tables' => []]);

        self::assertSame(400, $this->statusCode(), Json\encode($body));
        self::assertSame('https://soirely.com/errors/bad_request', $body['type'] ?? null);
        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function aPlanThatKeepsEveryRuleIsProposedWithChairsAndStamps(): void
    {
        [$one, $two] = [$this->addTable(4), $this->addTable(4)];
        $ada = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $bola = $this->guest('Bola Ade', reply: 'coming');
        $chidi = $this->companion('Chidi Obi');

        $result = $this->propose([
            ['tableId' => $one, 'why' => 'Family first.', 'guests' => [$this->ref($ada), $this->ref($chidi)]],
            ['tableId' => $two, 'why' => 'The other table.', 'guests' => [$this->ref($bola)]],
        ]);

        self::assertSame([], $result['leftOut']);
        self::assertSame(
            [[$one, 1, $this->ref($ada), 'Family first.'], [$one, 2, $this->ref($chidi), 'Family first.'], [$two, 1, $this->ref($bola), 'The other table.']],
            Vec\map($result['parts'], static fn (array $part): array => [$part['tableId'], $part['seat'], $part['guest'], $part['why']]),
        );
        self::assertNotSame('', $result['parts'][0]['stamp']);
    }

    #[Test]
    public function eachRuleTakesItsPartyOutWholeWithItsReason(): void
    {
        $small = $this->addTable(2);
        $big = $this->addTable(10);
        $other = $this->addTable(10);
        $split = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $partly = $this->guest('Bola Ade', ['Tunde Ade'], reply: 'coming');
        $crowd = $this->guest('Kemi Ade', ['Femi Ade', 'Yemi Ade'], reply: 'coming');
        $exit = $this->guest('Musa Bello', reply: 'coming', access: ['near_exit']);
        $wheelchair = $this->guest('Sade Bello', reply: 'coming', access: ['wheelchair_space']);
        $apartOne = $this->guest('Remi Lawal', reply: 'coming');
        $apartTwo = $this->guest('Wale Lawal', reply: 'coming');
        $this->note($apartOne, $apartTwo, 'apart');
        $seated = $this->guest('Ngozi Eze', reply: 'coming');
        $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $seated, 'kind' => 'table', 'placeId' => $other]);
        $maybe = $this->guest('Funmi Eze', reply: 'maybe');

        $result = $this->propose([
            ['tableId' => $big, 'why' => 'w', 'guests' => [$this->ref($split), $this->ref($partly), $this->ref($exit), $this->ref($wheelchair), $this->ref($apartOne), $this->ref($apartTwo), $this->ref($seated), $this->ref($maybe)]],
            ['tableId' => $other, 'why' => 'w', 'guests' => [$this->ref($this->companion('Chidi Obi'))]],
            ['tableId' => $small, 'why' => 'w', 'guests' => [$this->ref($crowd), $this->ref($this->companion('Femi Ade')), $this->ref($this->companion('Yemi Ade'))]],
            ['tableId' => Uuid::v7()->toRfc4122(), 'why' => 'w', 'guests' => ['g1']],
            ['why' => 'no table'],
        ]);

        $reasons = Dict\from_entries(Vec\map($result['leftOut'], static fn (array $out): array => [Str\join(Type\vec(Type\string())->coerce($out['part']['guests'] ?? []), ','), $out['reason']]));
        $expect = static fn (string $key): string => self::trans($key, [], 'en');

        self::assertSame($expect(SeatProposer::PARTY_SPLIT), $reasons[$this->ref($split)] ?? null);
        self::assertSame($expect(SeatProposer::PARTY_SPLIT), $reasons[$this->ref($this->companion('Chidi Obi'))] ?? null);
        self::assertSame($expect(SeatProposer::PARTLY_SEATED), $reasons[$this->ref($partly)] ?? null);
        self::assertSame($expect(SeatProposer::OVER_CAPACITY), $reasons[Str\join([$this->ref($crowd), $this->ref($this->companion('Femi Ade')), $this->ref($this->companion('Yemi Ade'))], ',')] ?? null, 'the party is taken out whole');
        self::assertSame($expect(SeatProposer::NEAR_EXIT), $reasons[$this->ref($exit)] ?? null);
        self::assertSame($expect(SeatProposer::WHEELCHAIR), $reasons[$this->ref($wheelchair)] ?? null);
        self::assertSame($expect(SeatProposer::APART), $reasons[$this->ref($apartTwo)] ?? null, 'the second of the pair meets the first');
        self::assertSame($expect(SeatProposer::ALREADY_SEATED), $reasons[$this->ref($seated)] ?? null);
        self::assertSame($expect(SeatProposer::NOT_COMING), $reasons[$this->ref($maybe)] ?? null);
        self::assertSame($expect(ProposalChecker::OUT_OF_REACH), $reasons['g1'] ?? null);
        self::assertSame($expect(ProposalChecker::INCOMPLETE), $reasons[''] ?? null);
        self::assertSame([$this->ref($apartOne)], Vec\map($result['parts'], static fn (array $part): string => $part['guest']));
    }

    #[Test]
    public function acceptSeatsATableWholeUnderTheAssistantsNameAndUndoTakesThemBack(): void
    {
        $table = $this->addTable(4);
        $ada = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $chidi = $this->companion('Chidi Obi');
        $result = $this->propose([['tableId' => $table, 'why' => 'w', 'guests' => [$this->ref($ada), $this->ref($chidi)]]]);
        $told = $this->toldSoFar();

        $answer = $this->accept($result['parts']);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame($told, $this->toldSoFar(), 'nobody is told of a seat the assistant proposed');
        self::assertSame([$table], $answer['accepted']);
        self::assertSame([], $answer['refused']);
        self::assertSame([[1, $ada], [2, $chidi]], $this->seatedAt($table));
        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['subjectId' => Uuid::fromString($ada), 'action' => GuestSeater::MOVED]) ?? self::fail('no audit entry');
        self::assertNotNull($entry->getAssistantProposedIn(), 'the audit entry names the assistant');

        $this->as($this->owner, 'POST', $this->plan() . '/guests/undo', ['moves' => $answer['moves']]);

        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->seatedAt($table));
    }

    #[Test]
    public function aTableChangedSinceIsRefusedAndAcceptAllSeatsTheOthers(): void
    {
        [$one, $two] = [$this->addTable(4), $this->addTable(4)];
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $bola = $this->guest('Bola Ade', reply: 'coming');
        $kemi = $this->guest('Kemi Ade', reply: 'coming');
        $result = $this->propose([
            ['tableId' => $one, 'why' => 'w', 'guests' => [$this->ref($ada)]],
            ['tableId' => $two, 'why' => 'w', 'guests' => [$this->ref($bola)]],
        ]);
        $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $kemi, 'kind' => 'table', 'placeId' => $one, 'seat' => 3]);

        $this->accept(Vec\filter($result['parts'], static fn (array $part): bool => $part['tableId'] === $one));
        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/seating_proposal_changed', $this->last()['type'] ?? null);

        $told = $this->toldSoFar();
        $answer = $this->accept($result['parts']);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame($told, $this->toldSoFar(), 'Accept all tells nobody either');
        self::assertSame([$two], $answer['accepted']);
        self::assertSame([$one], $answer['refused']);
        self::assertSame([[3, $kemi]], $this->seatedAt($one));
        self::assertSame([[1, $bola]], $this->seatedAt($two));
    }

    #[Test]
    public function anotherEventsGuestOrAMalformedIdInAnAcceptHasLeftTheProposal(): void
    {
        $table = $this->addTable(4);
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $result = $this->propose([['tableId' => $table, 'why' => 'w', 'guests' => [$this->ref($ada)]]]);
        $ours = $this->eventId;
        $this->eventId = $this->newEvent();
        $theirs = $this->guest('Zed Zee', reply: 'coming');
        $this->eventId = $ours;

        $stamp = $result['parts'][0]['stamp'];

        $this->acceptTables([['tableId' => $table, 'stamp' => $stamp, 'seats' => [['guestId' => $theirs, 'seat' => 2], ['guestId' => 'not-a-uuid', 'seat' => 3]]]]);

        self::assertSame(409, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('https://soirely.com/errors/seating_no_proposal', $this->last()['type'] ?? null);
        self::assertSame([], $this->seatedAt($table));

        $answer = $this->acceptTables([['tableId' => $table, 'stamp' => $stamp, 'seats' => [['guestId' => $ada, 'seat' => 1], ['guestId' => $theirs, 'seat' => 2], ['guestId' => 'not-a-uuid', 'seat' => 3]]]]);

        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame([$table], $answer['accepted']);
        self::assertSame([[1, $ada]], $this->seatedAt($table));
    }

    #[Test]
    public function anAcceptFromSomeoneWhoHasLostSeatingManageIs403WithNothingSeated(): void
    {
        $table = $this->addTable(4);
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $editor = $this->member('editor@ire.events', SeededRole::Member, EventRole::CanEdit);
        $result = $this->propose([['tableId' => $table, 'why' => 'w', 'guests' => [$this->ref($ada, $editor)]]], $editor);
        $person = self::em()->getRepository(EventPerson::class)->findOneBy(['event' => $this->eventId]) ?? self::fail('no event person');
        $person->setRole(EventRole::CanView);
        self::em()->flush();

        $this->accept($result['parts'], $editor);

        self::assertSame(403, $this->statusCode());
        self::assertSame([], $this->seatedAt($table));
    }

    #[Test]
    public function theScriptedStandInProposesFromWhatItReadsAndTheProposalIsAccepted(): void
    {
        $table = $this->addTable(4);
        $ada = $this->guest('Ada Obi', ['Chidi Obi'], reply: 'coming');
        $this->accept($this->scriptedSeatProposal());

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([[1, $ada], [2, $this->companion('Chidi Obi')]], $this->seatedAt($table));
    }

    #[Test]
    public function theAssistantSkipsTheFirstTableWhenASeatedLeadsCompanionsWillNotFitTogether(): void
    {
        $short = $this->addTable(2);
        $room = $this->addTable(4);
        $ada = $this->guest('Ada Obi', [null, null], reply: 'coming');
        $this->as($this->owner, 'POST', $this->plan() . '/guests/seat', ['guestId' => $ada, 'kind' => 'table', 'placeId' => $short, 'justGuest' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $plan = $this->read($this->owner, 'en')['data']['plan'];
        $tables = Type\vec(Type\shape(['id' => Type\string(), 'freeChairs' => Type\int()], true))->coerce($plan['tables']);
        self::assertSame([$short, 1], [$tables[0]['id'], $tables[0]['freeChairs']]);

        $parts = $this->scriptedSeatProposal();

        self::assertSame([$room, $room], Vec\map($parts, static fn (array $part): string => $part['tableId']));
    }

    #[Test]
    public function everyGuestAPartNamesComesBackWithItsIdUnnamedCompanionsIncluded(): void
    {
        $table = $this->addTable(4);
        $amaka = $this->guest('Amaka Bello', [null, null], reply: 'coming');
        $companions = Vec\map(
            Vec\filter(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['guests']), static fn (array $guest): bool => $amaka === ($guest['leadId'] ?? null)),
            static fn (array $guest): string => Type\string()->coerce($guest['id']),
        );
        self::assertCount(2, $companions);

        $result = $this->propose([['tableId' => $table, 'why' => 'w', 'guests' => Vec\map([$amaka, ...$companions], $this->ref(...))]]);

        self::assertSame([], $result['leftOut']);
        self::assertSame(
            [[$amaka, 'Amaka Bello'], [$companions[0], ''], [$companions[1], '']],
            Vec\map($result['parts'], static fn (array $part): array => [$result['about']['guests'][$part['guest']]['guestId'] ?? null, $result['about']['guests'][$part['guest']]['name'] ?? null]),
        );
    }

    #[Test]
    public function anAcceptWithoutItsProposeCallIsRefused(): void
    {
        $table = $this->addTable(4);
        $ada = $this->guest('Ada Obi', reply: 'coming');
        $result = $this->propose([['tableId' => $table, 'why' => 'w', 'guests' => [$this->ref($ada)]]]);

        $this->accept($result['parts'], callId: null);
        self::assertSame(422, $this->statusCode());
        $this->accept($result['parts'], callId: 'never_issued');
        self::assertSame(400, $this->statusCode());
        self::assertSame([], $this->seatedAt($table));
    }

    /** @return list<array{tableId: string, seat: int, guest: string, stamp: string, ...}> */
    private function scriptedSeatProposal(): array
    {
        $body = $this->as($this->owner, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => 'seating',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => '!seat']],
            'resources' => ['soirely://events/' . $this->eventId . '/seating-plan', 'soirely://events/' . $this->eventId . '/seating-plan/without-seat'],
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $call = Type\shape(['name' => Type\string(), 'args' => Type\dict(Type\string(), Type\mixed()), 'callId' => Type\string()])->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['toolCall'] ?? null);
        self::assertSame('propose_seats', $call['name']);

        $result = $this->callTool($this->owner, $call['callId'], $call['args']);

        return Type\vec(Type\shape(['tableId' => Type\string(), 'seat' => Type\int(), 'guest' => Type\string(), 'stamp' => Type\string()], true))->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($result['data'] ?? null)['result'] ?? null)['parts'] ?? null);
    }

    /** @param list<array<string, mixed>> $tables
     * @return array{parts: list<array{tableId: string, seat: int, guest: string, why: string, stamp: string, eventId: string}>, leftOut: list<array{part: array<string, mixed>, reason: string}>, about: array{guests: array<string, array{guestId: string, name: string}>}}
     */
    private function propose(array $tables, ?User $by = null): array
    {
        $this->chat($by ?? $this->owner, '!tool propose_seats');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $body = $this->callTool($by ?? $this->owner, 'scripted_call_1', ['eventId' => $this->eventId, 'tables' => $tables, 'notPlaced' => []]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\shape([
            'parts' => Type\vec(Type\shape(['tableId' => Type\string(), 'seat' => Type\int(), 'guest' => Type\string(), 'why' => Type\string(), 'stamp' => Type\string(), 'eventId' => Type\string()])),
            'leftOut' => Type\vec(Type\shape(['part' => Type\dict(Type\string(), Type\mixed()), 'reason' => Type\string()])),
            'about' => Type\shape(['guests' => Type\dict(Type\string(), Type\shape(['guestId' => Type\string(), 'name' => Type\string()]))]),
        ])->coerce(Type\shape(['data' => Type\shape(['result' => Type\mixed()], true)], true)->coerce($body)['data']['result']);
    }

    /** @param list<array{tableId: string, seat: int, guest: string, stamp: string, ...}> $parts
     * @return array<string, mixed>
     */
    private function accept(array $parts, ?User $by = null, ?string $callId = 'scripted_call_1'): array
    {
        $references = self::service(GuestReferences::class)->open($by ?? $this->owner, $this->organisation->getId(), self::SESSION);
        $tables = Dict\group_by($parts, static fn (array $part): string => $part['tableId']);

        return $this->acceptTables(Vec\map_with_key($tables, static fn (string $tableId, array $seats): array => [
            'tableId' => $tableId,
            'stamp' => $seats[0]['stamp'],
            'seats' => Vec\map($seats, static fn (array $part): array => ['guestId' => $references->guestOf($part['guest'])?->toRfc4122() ?? '', 'seat' => $part['seat']]),
        ]), $by, $callId);
    }

    /** @param list<array{tableId: string, stamp: string, seats: list<array{guestId: string, seat: int}>}> $tables
     * @return array<string, mixed>
     */
    private function acceptTables(array $tables, ?User $by = null, ?string $callId = 'scripted_call_1'): array
    {
        $who = self::em()->find(User::class, ($by ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request('POST', $this->plan() . '/assistant/accept', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            ...null === $callId ? [] : ['HTTP_ASSISTANT_CALL_ID' => $callId],
        ], content: Json\encode(['tables' => $tables]));

        return $this->last();
    }

    private function toldSoFar(): int
    {
        return self::em()->getRepository(GuestMessage::class)->count([]) + self::em()->getRepository(NotificationDelivery::class)->count([]);
    }

    /** @return array<string, mixed> */
    private function chat(User $by, string $message): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => 'seating',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => $message]],
        ]);
    }

    /** @param array<string, mixed> $args
     * @return array<string, mixed>
     */
    private function callTool(User $by, string $callId, array $args): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/tools/call', [
            'sessionId' => self::SESSION,
            'callId' => $callId,
            'name' => 'propose_seats',
            'args' => $args,
        ]);
    }

    /** @return list<string> */
    private function toolsListed(User $by, string $context = 'seating'): array
    {
        $body = $this->as($by, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=' . $context);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['tools'] ?? null), static fn (array $tool): string => $tool['name']);
    }

    private function draftsLeft(): string
    {
        return Json\encode(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=seating')['data'] ?? null)['drafting'] ?? null);
    }

    private function ref(string $guestId, ?User $by = null): string
    {
        return self::service(GuestReferences::class)->open($by ?? $this->owner, $this->organisation->getId(), self::SESSION)->of(Uuid::fromString($guestId), Uuid::fromString($this->eventId));
    }

    /** @return array{lookedAt: list<string>, data: array{plan: array<string, mixed>, without: array<string, mixed>}} */
    private function read(User $who, string $locale): array
    {
        $read = $this->readUris($who, AssistantContext::Seating, ['soirely://events/' . $this->eventId . '/seating-plan', 'soirely://events/' . $this->eventId . '/seating-plan/without-seat'], $locale);

        return ['lookedAt' => $read['lookedAt'], 'data' => ['plan' => Type\dict(Type\string(), Type\mixed())->coerce($read['data'][0]), 'without' => Type\dict(Type\string(), Type\mixed())->coerce($read['data'][1])]];
    }

    /** @param list<string> $uris
     * @return array{lookedAt: list<string>, data: list<mixed>}
     */
    private function readUris(User $who, AssistantContext $context, array $uris, string $locale): array
    {
        $scope = new ToolScope($who, $this->organisation->getId(), Uuid::fromString($this->eventId));
        $references = self::service(GuestReferences::class)->open($who, $this->organisation->getId(), null);
        $names = new NameSwap(self::service(ReadableGuests::class)->in($scope), $references);
        $read = self::service(ResourceReader::class)->read($scope, $context, $uris, new Reading($references, $context->readsNeedCodes(), $locale), $names, $locale);
        $chunks = Vec\filter(Str\split($read->section ?? '', "\n\n"), static fn (string $chunk): bool => Str\starts_with($chunk, 'soirely://'));

        return ['lookedAt' => $read->lookedAt, 'data' => Vec\map($chunks, static fn (string $chunk): mixed => Json\decode(Str\split($chunk, "\n", 2)[1] ?? 'null'))];
    }

    private function resolver(string $template): \App\AI\Resource\Resolver
    {
        return self::service(\App\AI\Resource\ResourceRegistry::class)->all()[$template] ?? self::fail('no resource ' . $template);
    }

    /** @param array<string, mixed> $parameters */
    private static function trans(string $key, array $parameters, string $locale): string
    {
        return self::service(TranslatorInterface::class)->trans($key, $parameters, null, $locale);
    }

    /** @return list<string> */
    private function tableIds(): array
    {
        return Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->planNow()['tables']), static fn (array $table): string => $table['id']);
    }

    /** @return list<array{0: int, 1: string}> */
    private function seatedAt(string $id): array
    {
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['tables']) as $table) {
            if ($table['id'] === $id) {
                return Vec\map(Type\vec(Type\shape(['seat' => Type\int(), 'guestId' => Type\string()]))->coerce($table['seated']), static fn (array $one): array => [$one['seat'], $one['guestId']]);
            }
        }

        self::fail('no table ' . $id);
    }

    /** @return array<string, mixed> */
    private function planNow(): array
    {
        $body = $this->as($this->owner, 'GET', $this->plan());

        return Type\dict(Type\string(), Type\mixed())->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['seating'] ?? null)['plan'] ?? null);
    }

    private function companion(string $name): string
    {
        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['guests']) as $guest) {
            if ($name === $guest['fullName']) {
                return Type\string()->coerce($guest['id']);
            }
        }

        self::fail('no ' . $name);
    }

    /** @param list<?string> $companions
     * @param list<string> $access
     * @param list<string> $diet
     */
    private function guest(string $name, array $companions = [], ?string $reply = null, array $access = [], array $diet = [], bool $household = false): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            ...$household ? ['invitedAsHousehold' => true] : [],
            'fullName' => $name,
            'companions' => Vec\map($companions, static fn (?string $companion): array => ['fullName' => $companion]),
            ...[] === $access && [] === $diet ? [] : ['needs' => ['access' => $access, 'diet' => $diet]],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];

        if (null !== $reply) {
            $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $id . '/record-reply', ['answer' => $reply, 'how' => 'phone', 'replace' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        return $id;
    }

    private function note(string $one, string $other, string $kind): void
    {
        $this->as($this->owner, 'POST', $this->plan() . '/notes', ['guestId' => $one, 'otherGuestId' => $other, 'kind' => $kind, 'replace' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    private function addTable(int $seats = 10): string
    {
        $body = $this->as($this->owner, 'POST', $this->plan() . '/tables', ['shape' => 'round']);
        $id = Type\string()->coerce($body['tableId'] ?? null);

        if (10 !== $seats) {
            $version = Type\int()->coerce(Vec\filter(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->planNow()['tables']), static fn (array $t): bool => $t['id'] === $id)[0]['version'] ?? null);
            $this->as($this->owner, 'PATCH', $this->plan() . '/tables/' . $id, ['seats' => $seats], '"' . $version . '"');
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        return $id;
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2030-06-12T16:00',
            'endsAt' => '2030-06-13T02:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::em()->getConnection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');

        return $id;
    }

    private function plan(): string
    {
        return '/api/events/' . $this->eventId . '/seating-plan';
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, SeededRole $seeded, EventRole $on): User
    {
        $user = $this->account($address);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => $seeded]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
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
