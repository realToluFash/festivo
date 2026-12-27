<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\GuestMessage;
use App\Entity\Membership;
use App\Entity\NotificationDelivery;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\ProposalOutcome;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The assistant drafts a message in Messages (sc-3994): when it is offered, the audience counted by the server, Insert's tokens, and each draft left out whole. */
final class AssistantMessagesTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'messages-session';

    private const string OPEN = "\u{E000}";

    private const string CLOSE = "\u{E001}";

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
    public function theDraftIsOfferedOnlyToWhoeverManagesMessagesWhileMessagesIsOpen(): void
    {
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);

        self::assertContains('propose_message', $this->toolsListed($this->owner));
        self::assertNotContains('propose_message', $this->toolsListed($viewer), 'Explains only without messages.manage');
        self::assertNotContains('propose_message', $this->toolsListed($this->owner, 'organiser'));
        self::assertNotContains('propose_message', $this->toolsListed($this->owner, 'seating'));

        $this->setEvent("status = 'draft'");
        self::assertNotContains('propose_message', $this->toolsListed($this->owner), 'a draft event cannot send');

        $this->setEvent("status = 'live', starts_at = NOW() - INTERVAL '40 days', starts_at_utc = NOW() - INTERVAL '40 days', ends_at = NOW() - INTERVAL '31 days', ends_at_utc = NOW() - INTERVAL '31 days', ended_at = NULL");
        self::assertNotContains('propose_message', $this->toolsListed($this->owner), 'finished more than 30 days ago');

        $this->setEvent("starts_at = NOW() - INTERVAL '20 days', starts_at_utc = NOW() - INTERVAL '20 days', ends_at = NOW() - INTERVAL '19 days', ends_at_utc = NOW() - INTERVAL '19 days'");
        self::assertContains('propose_message', $this->toolsListed($this->owner), 'a thank-you after the event');
    }

    #[Test]
    public function aDraftIsTheComposersAudienceCountedNowWithInsertsTokens(): void
    {
        $this->invited($this->guest('Ada Obi'));
        $this->invited($this->guest('Bola Ade'));
        $this->invited($this->guest('Chidi Eze', reply: 'coming'));
        $this->guest('Dayo Ola');

        $result = $this->propose([
            'conditions' => [['type' => 'notReplied']],
            'subject' => 'Can you come?',
            'message' => "{greeting}, will you join us at {event} on {date}?\n\n{hosts}",
        ]);

        self::assertSame([], $result['leftOut']);
        self::assertSame([[
            'eventId' => $this->eventId,
            'conditions' => [['type' => 'notReplied']],
            'count' => 2,
            'subject' => 'Can you come?',
            'message' => self::token('greeting') . ', will you join us at ' . self::token('event') . ' on ' . self::token('date') . "?\n\n" . self::token('hosts'),
        ]], $result['parts'], 'the count is the server\'s, never the model\'s');
    }

    #[Test]
    public function noConditionIsAllGuestsAndAGroupIsNamedAsTheComposerNamesIt(): void
    {
        $ada = $this->guest('Ada Obi');
        $this->guest('Bola Ade');
        $group = $this->group('Bride’s family', [$ada]);

        self::assertSame(2, $this->propose(['message' => 'Hello'])['parts'][0]['count'] ?? null);
        self::assertSame([], $this->propose(['message' => 'Hello'])['parts'][0]['conditions'] ?? null);

        $part = $this->propose(['conditions' => [['type' => 'inGroup', 'groupId' => $group]], 'message' => 'Hello'])['parts'][0] ?? self::fail('left out');

        self::assertSame(1, $part['count']);
        self::assertSame([['type' => 'inGroup', 'groupId' => $group, 'group' => ['name' => 'Bride’s family', 'deleted' => false]]], $part['conditions']);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function incomplete(): iterable
    {
        yield 'another placeholder' => [['message' => 'Hi {first name}, see you there']];
        yield 'a guest reference' => [['message' => 'Hi g7, see you there']];
        yield 'braces in Subject' => [['subject' => 'For {greeting}', 'message' => 'Hello']];
        yield 'a mark of its own' => [['message' => 'Hi ' . self::OPEN . 'name' . self::CLOSE]];
        yield 'a Message over 10,000' => [['message' => Str\repeat('a', 10_001)]];
        yield 'a Subject over 150' => [['subject' => Str\repeat('a', 151), 'message' => 'Hello']];
        yield 'no Message' => [['message' => '   ']];
        yield 'a condition the composer does not offer' => [['conditions' => [['type' => 'chosen']], 'message' => 'Hello']];
        yield 'a guest chosen by id' => [['conditions' => [['type' => 'notReplied', 'guestId' => '0193c1d6-0000-7000-8000-000000000001']], 'message' => 'Hello']];
        yield 'a group on another condition' => [['conditions' => [['type' => 'coming', 'groupId' => '0193c1d6-0000-7000-8000-000000000001']], 'message' => 'Hello']];
    }

    /** @param array<string, mixed> $args */
    #[Test]
    #[DataProvider('incomplete')]
    public function eachIncompleteDraftIsLeftOutWholeAndNothingIsCharged(array $args): void
    {
        $this->guest('Ada Obi');
        $drafts = $this->draftsLeft();

        $result = $this->propose($args);

        self::assertSame([], $result['parts']);
        self::assertSame([['part' => ['eventId' => $this->eventId], 'reason' => 'it was incomplete']], $result['leftOut']);
        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function aGroupNotInThisEventIsOutOfReachAndNamesNoAudience(): void
    {
        $other = $this->eventId;
        $this->eventId = $this->newEvent();
        $theirs = $this->group('Colleagues', []);
        $this->eventId = $other;
        $deleted = $this->group('Old group', []);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId . '/guest-groups/' . $deleted);
        $drafts = $this->draftsLeft();

        foreach ([$theirs, $deleted, Uuid::v7()->toRfc4122()] as $groupId) {
            $result = $this->propose(['conditions' => [['type' => 'inGroup', 'groupId' => $groupId]], 'message' => 'Hello']);

            self::assertSame([], $result['parts']);
            self::assertSame([['part' => ['eventId' => $this->eventId], 'reason' => 'it names something you can’t see here']], $result['leftOut']);
        }

        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function aDraftIsChargedOnceAndSendsSchedulesAndSavesNothing(): void
    {
        $this->invited($this->guest('Ada Obi'));
        $drafts = $this->draftsLeft();
        $told = $this->toldSoFar();

        $this->propose(['conditions' => [['type' => 'notReplied']], 'message' => '{greeting}, please reply']);

        self::assertNotSame($drafts, $this->draftsLeft());
        self::assertSame($told, $this->toldSoFar());
    }

    #[Test]
    public function theAppStillDraftsAMessageSinceOnlyBudgetsAreDraftedOnTheWeb(): void
    {
        $this->invited($this->guest('Ada Obi'));
        $this->client->setServerParameter('HTTP_X_DEVICE_ID', 'install-0123456789abcdef');

        $result = $this->propose(['conditions' => [['type' => 'notReplied']], 'message' => '{greeting}, please reply']);

        self::assertSame(1, Iter\count($result['parts']));
    }

    #[Test]
    public function aProposeCallFromSomeoneWithoutMessagesManageIsRefusedWithNothingCharged(): void
    {
        $viewer = $this->member('viewer@ire.events', SeededRole::Member, EventRole::CanView);
        $this->chat($viewer, '!tool get_event');
        $drafts = $this->draftsLeft();

        $this->callTool($viewer, ['eventId' => $this->eventId, 'message' => 'Hello']);

        self::assertSame(400, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function aProposeCallAfterTheEventClosedIsRefusedWithNothingCharged(): void
    {
        $this->chat($this->owner, '!tool propose_message');
        $drafts = $this->draftsLeft();
        $this->setEvent("status = 'draft'");

        $this->callTool($this->owner, ['eventId' => $this->eventId, 'message' => 'Hello']);

        self::assertSame(400, $this->statusCode(), Json\encode($this->last()));
        $this->setEvent("status = 'live'");
        self::assertSame($drafts, $this->draftsLeft());
    }

    #[Test]
    public function theChipsTurnReadsOnlyTheEventAndRecordsNoGuestsNameNorNeedCode(): void
    {
        $this->invited($this->guest('Ada Obi'));

        $body = $this->as($this->owner, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => 'messages',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => '!draft']],
            'resources' => ['soirely://events/' . $this->eventId],
        ]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        $data = Type\shape(['interactionId' => Type\string(), 'toolCall' => Type\shape(['name' => Type\string(), 'args' => Type\dict(Type\string(), Type\mixed()), 'callId' => Type\string()]), 'resources' => Type\mixed()], true)->coerce($body['data'] ?? null);
        self::assertSame('propose_message', $data['toolCall']['name']);

        $result = $this->callTool($this->owner, $data['toolCall']['args'], $data['toolCall']['callId']);
        self::assertSame(200, $this->statusCode(), Json\encode($result));
        self::assertSame(1, Type\shape(['data' => Type\shape(['result' => Type\shape(['parts' => Type\vec(Type\shape(['count' => Type\int()], true))], true)], true)], true)->coerce($result)['data']['result']['parts'][0]['count'] ?? null);

        $interaction = self::em()->find(AssistantInteraction::class, Uuid::fromString($data['interactionId'])) ?? self::fail('no interaction');
        $recorded = Json\encode([$interaction->getUserPrompt(), $interaction->getResourceContext(), $interaction->getResponse()]);
        self::assertSame(['soirely://events/' . $this->eventId], $interaction->getResources());
        self::assertStringNotContainsString('Ada', $recorded);
        self::assertStringNotContainsString('Obi', $recorded);
        self::assertStringNotContainsStringIgnoringCase('needs', (string) $interaction->getResourceContext());

        foreach ([ProposalOutcome::Accepted, ProposalOutcome::Discarded] as $outcome) {
            $this->as($this->owner, 'PUT', '/api/assistant/interactions/' . $data['interactionId'] . '/outcome', ['outcome' => $outcome->value]);
            self::assertSame(204, $this->statusCode(), $outcome->value);
            self::em()->clear();
            self::assertSame($outcome, self::em()->find(AssistantInteraction::class, Uuid::fromString($data['interactionId']))?->getProposalOutcome());
        }
    }

    private static function token(string $name): string
    {
        return self::OPEN . $name . self::CLOSE;
    }

    /**
     * @param array<string, mixed> $args
     *
     * @return array{parts: list<array<string, mixed>>, leftOut: list<array{part: mixed, reason: string}>}
     */
    private function propose(array $args): array
    {
        $this->chat($this->owner, '!tool propose_message');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $body = $this->callTool($this->owner, ['eventId' => $this->eventId, ...$args]);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\shape([
            'parts' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            'leftOut' => Type\vec(Type\shape(['part' => Type\mixed(), 'reason' => Type\string()])),
        ])->coerce(Type\shape(['data' => Type\shape(['result' => Type\mixed()], true)], true)->coerce($body)['data']['result']);
    }

    /** @return array<string, mixed> */
    private function chat(User $by, string $message): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/chat', [
            'context' => 'messages',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => $message]],
        ]);
    }

    /** @param array<string, mixed> $args
     * @return array<string, mixed>
     */
    private function callTool(User $by, array $args, string $callId = 'scripted_call_1'): array
    {
        return $this->as($by, 'POST', '/api/assistant/events/' . $this->eventId . '/tools/call', [
            'sessionId' => self::SESSION,
            'callId' => $callId,
            'name' => 'propose_message',
            'args' => $args,
        ]);
    }

    /** @return list<string> */
    private function toolsListed(User $by, string $context = 'messages'): array
    {
        $body = $this->as($by, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=' . $context);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce(Type\dict(Type\string(), Type\mixed())->coerce($body['data'] ?? null)['tools'] ?? null), static fn (array $tool): string => $tool['name']);
    }

    private function draftsLeft(): string
    {
        return Json\encode(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', '/api/assistant/events/' . $this->eventId . '/tools?context=messages')['data'] ?? null)['drafting'] ?? null);
    }

    private function toldSoFar(): int
    {
        return self::em()->getRepository(GuestMessage::class)->count([]) + self::em()->getRepository(NotificationDelivery::class)->count([]);
    }

    private function setEvent(string $set): void
    {
        self::em()->getConnection()->executeStatement('UPDATE events SET ' . $set . ' WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();
    }

    private function guest(string $name, ?string $reply = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['guest' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['guest']['id'];

        if (null !== $reply) {
            $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $id . '/record-reply', ['answer' => $reply, 'how' => 'phone', 'replace' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        return $id;
    }

    private function invited(string $guestId): void
    {
        self::em()->getConnection()->executeStatement('UPDATE guests SET invited_at = NOW() WHERE id = :id', ['id' => $guestId]);
    }

    /** @param list<string> $guestIds */
    private function group(string $name, array $guestIds): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guest-groups', ['name' => $name]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['group' => Type\shape(['id' => Type\string()], true)], true)->coerce($body)['group']['id'];

        foreach ($guestIds as $guestId) {
            self::em()->getConnection()->executeStatement('UPDATE guests SET group_id = :group WHERE id = :id', ['group' => $id, 'id' => $guestId]);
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

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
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
