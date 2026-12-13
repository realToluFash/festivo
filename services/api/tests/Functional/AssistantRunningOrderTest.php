<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Tool\ProposalChecker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\RunOfShow\Assistant\RunningOrderProposer;
use App\Domain\RunOfShow\ScheduleEditor;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\ScheduleItem;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The assistant's running order in Schedule (sc-3995): when it is offered, what the server takes out, and each line accepted alone through the schedule's own routes. */
final class AssistantRunningOrderTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'schedule-session';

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
    }

    #[Test]
    public function schedulesChatReadsTheEventAndItsScheduleAndNoNeedCodes(): void
    {
        self::assertSame(['soirely://events/{eventId}', 'soirely://events/{eventId}/schedule'], AssistantContext::Schedule->resourceTemplates());
        self::assertFalse(AssistantContext::Schedule->readsNeedCodes());
    }

    #[Test]
    public function theProposeToolIsOfferedOnlyWithRunOfShowManageInSchedule(): void
    {
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);

        self::assertContains('propose_running_order', $this->toolsListed($this->owner));
        self::assertNotContains('propose_running_order', $this->toolsListed($viewer), 'Explains only without run_of_show.manage');
        self::assertContains('get_event', $this->toolsListed($viewer));
        self::assertNotContains('propose_running_order', $this->toolsListed($this->owner, 'organiser'));
        self::assertNotContains('propose_running_order', $this->toolsListed($this->owner, 'seating'));
    }

    #[Test]
    public function itsShapeOffersNoDeleteNoRenameAndNoShowToGuests(): void
    {
        $tool = Type\shape(['inputSchema' => Type\shape(['properties' => Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))], true)], true)->coerce(
            Iter\first(Vec\filter($this->tools($this->owner), static fn (array $tool): bool => 'propose_running_order' === ($tool['name'] ?? null))),
        );
        $properties = $tool['inputSchema']['properties'];

        self::assertSame(['eventId', 'additions', 'moves'], Vec\keys($properties));
        $moves = Type\shape(['items' => Type\shape(['properties' => Type\dict(Type\string(), Type\mixed())], true)], true)->coerce($properties['moves']);
        self::assertSame(['itemId', 'startsAt', 'lengthMinutes'], Vec\keys($moves['items']['properties']));
        self::assertStringNotContainsString('showToGuests', Json\encode($properties));
        self::assertStringNotContainsString('delete', Str\lowercase(Json\encode($properties)));
    }

    #[Test]
    public function aCallWithNoLineIsRefusedAndNotCharged(): void
    {
        $this->chat($this->owner, '!tool propose_running_order');
        $drafts = $this->draftsLeft();

        $this->callTool($this->owner, ['eventId' => $this->eventId, 'additions' => [], 'moves' => []]);

        self::assertSame(422, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function aPlanWithinTheRulesComesBackInTimeOrderWithEachMovesBefore(): void
    {
        $dinner = $this->item('Dinner', '2030-06-12T20:00', 90, place: 'Main hall', owner: 'Chef Bola');

        $result = $this->propose(
            additions: [['startsAt' => '2030-06-12T19:30', 'lengthMinutes' => 30, 'title' => 'Speech', 'place' => 'Main hall', 'ownerName' => 'Funmi', 'ownerRole' => 'MC']],
            moves: [['itemId' => $dinner, 'startsAt' => '2030-06-12T20:15', 'lengthMinutes' => 75]],
        );

        self::assertSame([], $result['leftOut']);
        self::assertSame(
            [
                ['', 0, '2030-06-12T19:30', 30, 'Speech', 'Main hall', 'Funmi', 'MC', '', RunningOrderProposer::NO_LENGTH],
                [$dinner, 1, '2030-06-12T20:15', 75, 'Dinner', 'Main hall', 'Chef Bola', '', '2030-06-12T20:00', 90],
            ],
            Vec\map($result['parts'], static fn (array $line): array => [
                $line['itemId'], $line['version'], $line['startsAt'], $line['lengthMinutes'], $line['title'], $line['place'], $line['ownerName'], $line['ownerRole'], $line['wasStartsAt'], $line['wasLengthMinutes'],
            ]),
        );
    }

    #[Test]
    public function theAppStillDraftsARunningOrderSinceOnlyBudgetsAreDraftedOnTheWeb(): void
    {
        $dinner = $this->item('Dinner', '2030-06-12T20:00', 90);
        $this->client->setServerParameter('HTTP_X_DEVICE_ID', 'install-0123456789abcdef');

        $result = $this->propose(moves: [['itemId' => $dinner, 'startsAt' => '2030-06-12T20:30', 'lengthMinutes' => 60]]);

        self::assertSame([$dinner], Vec\map($result['parts'], static fn (array $line): string => $line['itemId']));
    }

    #[Test]
    public function aMoveKeepsTheItemsOwnTitlePlaceAndOwnerWhateverTheModelSends(): void
    {
        $dinner = $this->item('Dinner', '2030-06-12T20:00', 90, place: 'Main hall');

        $result = $this->propose(moves: [['itemId' => $dinner, 'startsAt' => '2030-06-12T20:30', 'lengthMinutes' => 60, 'title' => 'Supper', 'place' => 'Garden', 'showToGuests' => true]]);

        self::assertSame(['Dinner', 'Main hall'], [$result['parts'][0]['title'], $result['parts'][0]['place']]);
    }

    #[Test]
    public function eachRuleTakesItsLineOutWithItsReason(): void
    {
        $fixed = $this->item('Ceremony', '2030-06-12T16:00', 60, fixed: true);
        $other = $this->otherEventsItem();

        $result = $this->propose(
            additions: [
                ['startsAt' => '2030-06-12T03:59', 'lengthMinutes' => 10, 'title' => 'Too early'],
                ['startsAt' => '2030-06-13T02:01', 'lengthMinutes' => 10, 'title' => 'Too late'],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 10, 'title' => '   '],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 721, 'title' => 'Too long'],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => -5, 'title' => 'Negative'],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 10, 'title' => Str\repeat('t', 121)],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 10, 'title' => 'Place', 'place' => Str\repeat('p', 61)],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 10, 'title' => 'Owner', 'ownerName' => Str\repeat('o', 121)],
                ['startsAt' => '2030-06-12T17:00', 'lengthMinutes' => 10, 'title' => 'Role', 'ownerRole' => Str\repeat('r', 41)],
                ['startsAt' => 'six o’clock', 'lengthMinutes' => 10, 'title' => 'Unreadable'],
                ['startsAt' => '2030-06-12T04:00', 'lengthMinutes' => 0, 'title' => 'Set-up'],
            ],
            moves: [
                ['itemId' => $fixed, 'startsAt' => '2030-06-12T16:30', 'lengthMinutes' => 60],
                ['itemId' => $other, 'startsAt' => '2030-06-12T16:30', 'lengthMinutes' => 60],
                ['itemId' => $fixed],
            ],
        );
        $reason = self::trans(...);
        $reasons = Vec\map($result['leftOut'], static fn (array $out): array => [Type\string()->coerce($out['part']['title'] ?? $out['part']['itemId'] ?? ''), $out['reason']]);

        self::assertEqualsCanonicalizing([
            ['Ceremony', $reason(RunningOrderProposer::FIXED)],
            [$other, $reason(ProposalChecker::OUT_OF_REACH)],
            [$fixed, $reason(ProposalChecker::INCOMPLETE)],
            ['Too early', $reason(RunningOrderProposer::OUTSIDE)],
            ['Too late', $reason(RunningOrderProposer::OUTSIDE)],
            ['', $reason(RunningOrderProposer::LIMITS)],
            ['Too long', $reason(RunningOrderProposer::LIMITS)],
            ['Negative', $reason(RunningOrderProposer::LIMITS)],
            [Str\repeat('t', 121), $reason(RunningOrderProposer::LIMITS)],
            ['Place', $reason(RunningOrderProposer::LIMITS)],
            ['Owner', $reason(RunningOrderProposer::LIMITS)],
            ['Role', $reason(RunningOrderProposer::LIMITS)],
            ['Unreadable', $reason(RunningOrderProposer::LIMITS)],
        ], $reasons);
        self::assertSame(['Set-up'], Vec\map($result['parts'], static fn (array $line): string => $line['title']));
    }

    #[Test]
    public function theReasonsAreWordedInEveryLanguage(): void
    {
        foreach ([RunningOrderProposer::OUTSIDE, RunningOrderProposer::LIMITS, RunningOrderProposer::FIXED, RunningOrderProposer::FULL] as $key) {
            foreach (['en', 'es', 'fr', 'pt'] as $locale) {
                self::assertNotSame($key, self::trans($key, $locale), "{$key} in {$locale}");
            }
        }

        self::assertSame('it starts outside the event’s times', self::trans(RunningOrderProposer::OUTSIDE));
        self::assertSame('the schedule would pass 200 items', self::trans(RunningOrderProposer::FULL));
    }

    #[Test]
    public function pastTwoHundredItemsTheEarliestNewItemsAreKept(): void
    {
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');

        for ($i = 0; $i < ScheduleItem::PER_EVENT_MAXIMUM - 2; ++$i) {
            self::em()->persist(new ScheduleItem($event, 'Item ' . $i, new DateTimeImmutable('2030-06-12 05:00', new DateTimeZone('UTC')), null));
        }

        self::em()->flush();

        $result = $this->propose(additions: [
            ['startsAt' => '2030-06-12T22:00', 'lengthMinutes' => 10, 'title' => 'Third'],
            ['startsAt' => '2030-06-12T18:00', 'lengthMinutes' => 10, 'title' => 'First'],
            ['startsAt' => '2030-06-12T20:00', 'lengthMinutes' => 10, 'title' => 'Second'],
        ]);

        self::assertSame(['First', 'Second'], Vec\map($result['parts'], static fn (array $line): string => $line['title']));
        self::assertSame([['Third', self::trans(RunningOrderProposer::FULL)]], Vec\map($result['leftOut'], static fn (array $out): array => [$out['part']['title'] ?? null, $out['reason']]));
    }

    #[Test]
    public function acceptingANewItemAndAChangeSavesEachAsThePersonProposedByTheAssistant(): void
    {
        $dinner = $this->item('Dinner', '2030-06-12T20:00', 90, place: 'Main hall');
        $result = $this->propose(
            additions: [['startsAt' => '2030-06-12T19:30', 'lengthMinutes' => 30, 'title' => 'Speech']],
            moves: [['itemId' => $dinner, 'startsAt' => '2030-06-12T20:15', 'lengthMinutes' => 75]],
        );
        [$new, $change] = $result['parts'];

        $added = $this->as($this->owner, 'POST', $this->items(), ['title' => $new['title'], 'startsAt' => $new['startsAt'], 'lengthMinutes' => $new['lengthMinutes'], 'place' => null, 'ownerName' => null, 'ownerRole' => null], callId: 'scripted_call_1');
        self::assertSame(201, $this->statusCode(), Json\encode($added));
        $this->as($this->owner, 'PUT', $this->items() . '/' . $dinner, ['title' => 'Dinner', 'startsAt' => $change['startsAt'], 'lengthMinutes' => $change['lengthMinutes'], 'place' => 'Main hall'], ifMatch: '"' . $change['version'] . '"', callId: 'scripted_call_1');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        foreach ([[Type\string()->coerce($added['itemId'] ?? null), ScheduleEditor::ADDED], [$dinner, ScheduleEditor::CHANGED]] as [$id, $action]) {
            $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['subjectId' => Uuid::fromString($id), 'action' => $action]) ?? self::fail("no {$action} entry");
            self::assertNotNull($entry->getAssistantProposedIn(), "{$action} names the assistant");
            self::assertTrue($entry->getActorId()?->equals($this->owner->getId()) ?? false, "{$action} is the person's");
        }
    }

    #[Test]
    public function aChangeToAnItemChangedOrDeletedSinceIsRefusedAloneAndTheLimitAtAccept(): void
    {
        $dinner = $this->item('Dinner', '2030-06-12T20:00', 90);
        $toasts = $this->item('Toasts', '2030-06-12T19:00', 30);
        $result = $this->propose(moves: [
            ['itemId' => $dinner, 'startsAt' => '2030-06-12T20:15', 'lengthMinutes' => 75],
            ['itemId' => $toasts, 'startsAt' => '2030-06-12T19:15', 'lengthMinutes' => 30],
        ]);
        $this->as($this->owner, 'PUT', $this->items() . '/' . $dinner, ['title' => 'Dinner', 'startsAt' => '2030-06-12T20:05', 'lengthMinutes' => 90], ifMatch: '"1"');
        self::assertSame(200, $this->statusCode());
        $this->as($this->owner, 'DELETE', $this->items() . '/' . $toasts);
        self::assertSame(200, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->items() . '/' . $dinner, ['title' => 'Dinner', 'startsAt' => '2030-06-12T20:15', 'lengthMinutes' => 75], ifMatch: '"' . $result['parts'][1]['version'] . '"', callId: 'scripted_call_1');
        self::assertSame(412, $this->statusCode());
        $this->as($this->owner, 'PUT', $this->items() . '/' . $toasts, ['title' => 'Toasts', 'startsAt' => '2030-06-12T19:15', 'lengthMinutes' => 30], ifMatch: '"1"', callId: 'scripted_call_1');
        self::assertSame(404, $this->statusCode());

        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('no event');

        for ($i = 0; $i < ScheduleItem::PER_EVENT_MAXIMUM - 1; ++$i) {
            self::em()->persist(new ScheduleItem($event, 'Item ' . $i, new DateTimeImmutable('2030-06-12 05:00', new DateTimeZone('UTC')), null));
        }

        self::em()->flush();
        $body = $this->as($this->owner, 'POST', $this->items(), ['title' => 'Speech', 'startsAt' => '2030-06-12T19:30', 'lengthMinutes' => 30], callId: 'scripted_call_1');
        self::assertSame(409, $this->statusCode());
        self::assertSame('https://soirely.com/errors/schedule_item_limit', $body['type'] ?? null);
    }

    #[Test]
    public function theScriptedStandInPutsASpeechBeforeDinnerOrSaysThereIsNone(): void
    {
        $drafts = $this->draftsLeft();
        $body = $this->chat($this->owner, '!draft', withSchedule: true);
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertNull(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['toolCall'] ?? null);
        self::assertSame($drafts, $this->draftsLeft(), 'nothing to place is answered as a question');

        $this->item('Dinner', '2030-06-12T20:00', 90);
        $body = $this->chat($this->owner, '!draft', withSchedule: true);
        $call = Type\shape(['name' => Type\string(), 'args' => Type\dict(Type\string(), Type\mixed()), 'callId' => Type\string()])->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['toolCall'] ?? null);
        self::assertSame('propose_running_order', $call['name']);

        $answer = $this->callTool($this->owner, $call['args'], $call['callId']);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertNotSame($drafts, $this->draftsLeft(), 'a draft is charged');
        self::assertSame([['Speech', '2030-06-12T19:30', 30]], Vec\map(self::drafted($answer)['parts'], static fn (array $line): array => [$line['title'], $line['startsAt'], $line['lengthMinutes']]));
    }

    /**
     * @param list<array<string, mixed>> $additions
     * @param list<array<string, mixed>> $moves
     *
     * @return array{parts: list<array{eventId: string, itemId: string, version: int, startsAt: string, lengthMinutes: int, title: string, place: string, ownerName: string, ownerRole: string, wasStartsAt: string, wasLengthMinutes: int}>, leftOut: list<array{part: array<string, mixed>, reason: string}>}
     */
    private function propose(array $additions = [], array $moves = []): array
    {
        $this->chat($this->owner, '!tool propose_running_order');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $body = $this->callTool($this->owner, ['eventId' => $this->eventId, 'additions' => $additions, 'moves' => $moves]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return self::drafted($body);
    }

    /** @return array{parts: list<array{eventId: string, itemId: string, version: int, startsAt: string, lengthMinutes: int, title: string, place: string, ownerName: string, ownerRole: string, wasStartsAt: string, wasLengthMinutes: int}>, leftOut: list<array{part: array<string, mixed>, reason: string}>} */
    private static function drafted(mixed $body): array
    {
        return Type\shape([
            'parts' => Type\vec(Type\shape([
                'eventId' => Type\string(),
                'itemId' => Type\string(),
                'version' => Type\int(),
                'startsAt' => Type\string(),
                'lengthMinutes' => Type\int(),
                'title' => Type\string(),
                'place' => Type\string(),
                'ownerName' => Type\string(),
                'ownerRole' => Type\string(),
                'wasStartsAt' => Type\string(),
                'wasLengthMinutes' => Type\int(),
            ])),
            'leftOut' => Type\vec(Type\shape(['part' => Type\dict(Type\string(), Type\mixed()), 'reason' => Type\string()])),
        ])->coerce(Type\shape(['data' => Type\shape(['result' => Type\mixed()], true)], true)->coerce($body)['data']['result']);
    }

    /** @return array<string, mixed> */
    private function chat(User $by, string $message, bool $withSchedule = false): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => 'schedule',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => $message]],
            ...$withSchedule ? ['resources' => ['soirely://events/' . $this->eventId . '/schedule']] : [],
        ]);
    }

    /**
     * @param array<string, mixed> $args
     *
     * @return array<string, mixed>
     */
    private function callTool(User $by, array $args, string $callId = 'scripted_call_1'): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/tools/call', [
            'sessionId' => self::SESSION,
            'callId' => $callId,
            'name' => 'propose_running_order',
            'args' => $args,
        ]);
    }

    /** @return list<array<string, mixed>> */
    private function tools(User $by, string $context = 'schedule'): array
    {
        $body = $this->as($by, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=' . $context);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['tools'] ?? null);
    }

    /** @return list<string> */
    private function toolsListed(User $by, string $context = 'schedule'): array
    {
        return Vec\map($this->tools($by, $context), static fn (array $tool): string => Type\string()->coerce($tool['name'] ?? null));
    }

    private function draftsLeft(): string
    {
        return Json\encode(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=schedule')['data'] ?? null)['drafting'] ?? null);
    }

    private function item(string $title, string $startsAt, int $length, ?string $place = null, ?string $owner = null, bool $fixed = false): string
    {
        $body = $this->as($this->owner, 'POST', $this->items(), ['title' => $title, 'startsAt' => $startsAt, 'lengthMinutes' => $length, 'place' => $place, 'ownerName' => $owner, 'fixedTime' => $fixed]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\string()->coerce($body['itemId'] ?? null);
    }

    private function otherEventsItem(): string
    {
        $mine = $this->eventId;
        $this->eventId = $this->newEvent();
        $id = $this->item('Elsewhere', '2030-06-12T17:00', 30);
        $this->eventId = $mine;

        return $id;
    }

    private function items(): string
    {
        return '/api/events/' . $this->eventId . '/schedule/items';
    }

    /** @param array<string, int|string> $parameters */
    private static function trans(string $key, string $locale = 'en', array $parameters = []): string
    {
        return self::service(TranslatorInterface::class)->trans($key, $parameters, null, $locale);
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
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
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

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null, ?string $ifMatch = null, ?string $callId = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
            ...null === $callId ? [] : ['HTTP_ASSISTANT_CALL_ID' => $callId],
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
