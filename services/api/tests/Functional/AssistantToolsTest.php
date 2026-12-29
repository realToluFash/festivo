<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\InteractionEraser;
use App\AI\Tool\ToolRegistry;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantToolCall;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\ToolCallOutcome;
use App\Http\Exception\ApiException;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\ProposingTool;
use App\Tests\Double\Assistant\WritingReadTool;
use App\Tests\Double\RefusingRateLimiterFactory;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use stdClass;
use Symfony\Component\RateLimiter\RateLimiterFactory;
use Symfony\Component\Uid\Uuid;

/** Tools run on the server, behind the asking person's grants, each call traced to the answer that asked for it (sc-79). */
final class AssistantToolsTest extends ApiTestCase
{
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'session-79';

    private const string CALL = 'scripted_call_1';

    private User $owner;

    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        WritingReadTool::$runs = 0;
        ProposingTool::$runs = 0;

        $this->owner = $this->account('owner@example.com');
        self::onboard($this->owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->owner->getId()]) ?? self::fail('no membership');
        $this->organisation = $membership->getOrganisation();
        $this->signIn($this->owner);
    }

    #[Test]
    public function getEventAnswersItsFieldsAndNothingElse(): void
    {
        $event = $this->anEvent($this->organisation);
        $event->setVenue('Eko Hotel', 'Plot 1415 Adetokunbo Ademola St, Lagos', 'Plot 1415 Adetokunbo Ademola St', null, 'Lagos', 'Lagos', null, 'NG', null, null);
        self::em()->flush();
        $this->issueCall(self::eventPath($event));

        $body = $this->callTool(self::eventPath($event), 'get_event', ['eventId' => $event->getId()->toRfc4122()]);

        self::assertResponseIsSuccessful();
        self::assertSame(self::CALL, $body['data']['callId']);
        self::assertSame([
            'name' => 'Ada’s Wedding',
            'type' => 'wedding',
            'status' => $event->getStatus()->value,
            'startsAt' => '2027-03-06T14:00:00+01:00',
            'endsAt' => '2027-03-06T22:00:00+01:00',
            'timeZone' => 'Africa/Lagos',
            'currency' => 'NGN',
            'venueName' => 'Eko Hotel',
            'venueCity' => 'Lagos',
            'venueCountryCode' => 'NG',
            'replyBy' => null,
        ], $body['data']['result']);
    }

    #[Test]
    public function anEventOutOfReachIsNotFoundAndEveryCaseReadsTheSame(): void
    {
        $member = $this->member('member@example.com');
        $theirs = $this->anEvent($this->organisation);
        $notTheirs = $this->anEvent($this->organisation);
        self::onEvent($member, $theirs->getId()->toRfc4122(), EventRole::CanView);
        $elsewhere = $this->anEvent($this->anotherOrganisation());
        $this->signIn($member);
        $this->issueCall($this->organisationPath());

        $bodies = Vec\map(
            [$notTheirs->getId()->toRfc4122(), $elsewhere->getId()->toRfc4122(), Uuid::v7()->toRfc4122()],
            function (string $eventId): array {
                $body = $this->callTool($this->organisationPath(), 'get_event', ['eventId' => $eventId]);
                self::assertResponseStatusCodeSame(404);

                return $body;
            },
        );

        $bodies = Vec\map($bodies, static fn (array $body): array => Dict\diff_by_key($body, ['correlationId' => true]));
        self::assertSame(ErrorCode::NotFound->type(), $bodies[0]['type']);
        self::assertSame(self::worded(ApiException::notFound('access.not_found')), $bodies[0]['detail']);
        self::assertSame($bodies[0], $bodies[1]);
        self::assertSame($bodies[0], $bodies[2]);
    }

    #[Test]
    public function theOrganisationsConversationReachesAnEventThePersonMaySee(): void
    {
        $member = $this->member('member@example.com');
        $theirs = $this->anEvent($this->organisation);
        self::onEvent($member, $theirs->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);
        $this->issueCall($this->organisationPath());

        $body = $this->callTool($this->organisationPath(), 'get_event', ['eventId' => $theirs->getId()->toRfc4122()]);

        self::assertResponseIsSuccessful();
        self::assertSame('Ada’s Wedding', $body['data']['result']['name']);
    }

    #[Test]
    public function anEventsConversationReachesNoOtherEventEvenOneThePersonMaySee(): void
    {
        $here = $this->anEvent($this->organisation);
        $there = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($here));

        $body = $this->callTool(self::eventPath($here), 'get_event', ['eventId' => $there->getId()->toRfc4122()]);

        self::assertResponseStatusCodeSame(404);
        self::assertSame(ErrorCode::NotFound->type(), $body['type']);
    }

    #[Test]
    public function anArgumentThatDoesNotFitTheToolIsABadRequestNamingIt(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));

        foreach (['missing' => [], 'not a uuid' => ['eventId' => 'not-a-uuid'], 'not a string' => ['eventId' => 42]] as $case => $args) {
            $body = $this->callTool(self::eventPath($event), 'get_event', $args);

            self::assertResponseStatusCodeSame(400, $case);
            self::assertSame(ErrorCode::BadRequest->type(), $body['type'], $case);
            self::assertSame('args.eventId', $body['violations'][0]['propertyPath'], $case);
        }
    }

    /** One walk over every tool, in every context, for members who hold each tool's permission and members who do not, in both kinds of conversation (sc-79, sc-77). A floor plan's turn is refused at the chat for them, so no call is issued to walk: `AssistantFloorPlanTest` holds it. */
    #[Test]
    public function whatIsListedIsExactlyWhatMayBeCalled(): void
    {
        $tools = self::service(ToolRegistry::class)->all();
        self::assertNotEmpty($tools);
        $event = $this->anEvent($this->organisation);

        foreach ([EventRole::CanWorkFloor, EventRole::CanView, EventRole::CanEdit] as $i => $role) {
            $member = $this->member("member-{$i}@example.com");
            self::onEvent($member, $event->getId()->toRfc4122(), $role);
            $this->signIn($member);

            foreach (Vec\filter(AssistantContext::cases(), static fn (AssistantContext $context): bool => AssistantContext::FloorPlan !== $context) as $context) {
                foreach ([self::eventPath($event), $this->organisationPath()] as $path) {
                    $this->issueCall($path, $context);
                    $listed = $this->listedTools($path, $context);

                    foreach ($tools as $name => $tool) {
                        $body = $this->callTool($path, $name, ['eventId' => $event->getId()->toRfc4122(), 'name' => 'Renamed']);
                        $refusedAsUnknown = 400 === $this->client->getResponse()->getStatusCode() && self::toolUnknown($name) === ($body['detail'] ?? null);

                        self::assertSame(Iter\contains($listed, $name), !$refusedAsUnknown, "{$role->value} in {$context->value} on {$path}: {$name}");
                    }
                }
            }
        }
    }

    #[Test]
    public function aCallIsJudgedByItsTurnsContextAndNotByOneItNames(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));
        self::em()->getConnection()->executeStatement("UPDATE assistant_interactions SET context = 'retired'");
        $args = ['eventId' => $event->getId()->toRfc4122()];

        $this->client->request('POST', self::eventPath($event) . '/call', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'sessionId' => self::SESSION,
            'callId' => self::CALL,
            'name' => 'get_event',
            'args' => $args,
            'context' => AssistantContext::Organiser->value,
        ]));

        self::assertResponseStatusCodeSame(400);
        self::assertSame(self::toolUnknown('get_event'), $this->decode()['detail'] ?? null);
        self::assertSame(ToolCallOutcome::Refused, $this->lastCall()->getOutcome());
    }

    #[Test]
    public function theListIsRefusedWithoutAContextOrWithOneThatDoesNotExist(): void
    {
        $event = $this->anEvent($this->organisation);

        foreach ([self::eventPath($event), $this->organisationPath()] as $path) {
            $this->client->request('GET', $path);
            self::assertResponseStatusCodeSame(422, $path);
            self::assertSame('context', $this->decode()['violations'][0]['propertyPath'] ?? null, $path);

            $this->client->request('GET', $path . '?context=planner');
            self::assertResponseStatusCodeSame(400, $path);
            self::assertSame(self::worded(new ApiException(ErrorCode::BadRequest, 'assistant.context_unknown', parameters: ['{context}' => 'planner', '{known}' => 'organiser, overview, seating, messages, schedule, budget, enquiry_event, floor_plan'])), $this->decode()['detail'] ?? null, $path);
        }
    }

    #[Test]
    public function theListGivesEachToolItsNameDescriptionAndInputSchema(): void
    {
        $event = $this->anEvent($this->organisation);

        $this->client->request('GET', self::eventPath($event) . '?context=organiser');
        $tools = $this->decode()['data']['tools'];
        $getEvent = Vec\filter($tools, static fn (array $tool): bool => 'get_event' === $tool['name'])[0] ?? self::fail('get_event not listed');

        self::assertSame(['name', 'description', 'inputSchema'], Vec\keys($getEvent));
        self::assertSame(['eventId'], $getEvent['inputSchema']['required']);
        self::assertSame('uuid', $getEvent['inputSchema']['properties']['eventId']['format']);
    }

    #[Test]
    public function aToolThePersonMayNotUseIsRefusedAsAnUnknownOneIs(): void
    {
        $member = $this->member('viewer@example.com');
        $event = $this->anEvent($this->organisation);
        self::onEvent($member, $event->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);
        $this->issueCall(self::eventPath($event));

        $notHeld = $this->callTool(self::eventPath($event), 'test_propose_and_save', ['eventId' => $event->getId()->toRfc4122(), 'name' => 'Mine now']);
        $status = $this->client->getResponse()->getStatusCode();
        $nonsense = $this->callTool(self::eventPath($event), 'no_such_tool', []);

        self::assertSame(400, $status);
        self::assertSame(self::toolUnknown('test_propose_and_save'), $notHeld['detail'] ?? null);
        self::assertSame(self::toolUnknown('no_such_tool'), $nonsense['detail'] ?? null);
        self::assertSame(Dict\diff_by_key($notHeld, ['detail' => true, 'correlationId' => true]), Dict\diff_by_key($nonsense, ['detail' => true, 'correlationId' => true]));
        self::assertNotContains('test_propose_and_save', $this->listedTools(self::eventPath($event)));
        self::assertSame(0, ProposingTool::$runs);
        self::assertSame('Ada’s Wedding', $this->reload($event)->getName());
    }

    #[Test]
    public function aProposeToolInTheOrganisationsConversationReachesNoEventWhereItsPermissionIsNotHeld(): void
    {
        $member = $this->member('editor@example.com');
        $edited = $this->anEvent($this->organisation);
        $viewed = $this->anEvent($this->organisation);
        self::onEvent($member, $edited->getId()->toRfc4122(), EventRole::CanEdit);
        self::onEvent($member, $viewed->getId()->toRfc4122(), EventRole::CanView);
        $this->signIn($member);
        $this->issueCall($this->organisationPath());

        $body = $this->callTool($this->organisationPath(), 'test_propose_and_save', ['eventId' => $viewed->getId()->toRfc4122(), 'name' => 'Mine now']);

        self::assertResponseStatusCodeSame(404);
        self::assertSame(self::worded(ApiException::notFound('access.not_found')), $body['detail']);
        self::assertSame(0, ProposingTool::$runs);
        self::assertSame('Ada’s Wedding', $this->reload($viewed)->getName());
        self::assertSame(ToolCallOutcome::NotFound, $this->lastCall()->getOutcome());
    }

    #[Test]
    public function aProposeToolThatSavesAChangeFailsAndKeepsNothing(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));

        $body = $this->callTool(self::eventPath($event), 'test_propose_and_save', ['eventId' => $event->getId()->toRfc4122(), 'name' => 'Ada and Tunde']);

        self::assertResponseStatusCodeSame(500);
        self::assertSame(ErrorCode::InternalError->type(), $body['type']);
        self::assertSame(1, ProposingTool::$runs);
        self::assertSame('Ada’s Wedding', $this->reload($event)->getName());
        self::assertSame(ToolCallOutcome::Failed, $this->lastCall()->getOutcome());
    }

    #[Test]
    public function aReadToolThatSavesAChangeFailsAndKeepsNothing(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));

        $body = $this->callTool(self::eventPath($event), 'test_read_that_writes', ['eventId' => $event->getId()->toRfc4122()]);

        self::assertResponseStatusCodeSame(500);
        self::assertSame(ErrorCode::InternalError->type(), $body['type']);
        self::assertSame(1, WritingReadTool::$runs);
        self::assertSame('Ada’s Wedding', $this->reload($event)->getName());
        self::assertSame(ToolCallOutcome::Failed, $this->lastCall()->getOutcome());
    }

    #[Test]
    public function aCallNoAnswerAskedForIsRefusedAndNothingRuns(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));
        $args = ['eventId' => $event->getId()->toRfc4122(), 'name' => 'Should not happen'];

        foreach (['an unknown call' => [self::SESSION, 'toolu_never_issued'], 'another conversation' => ['another-session', self::CALL]] as $case => [$session, $call]) {
            $body = $this->callTool(self::eventPath($event), 'test_propose_and_save', $args, $session, $call);

            self::assertResponseStatusCodeSame(400, $case);
            self::assertSame(self::worded(new ApiException(ErrorCode::BadRequest, 'assistant.call_unknown', parameters: ['{callId}' => $call])), $body['detail'] ?? null, $case);
        }

        $this->callTool($this->organisationPath(), 'test_propose_and_save', $args);
        self::assertResponseStatusCodeSame(400, 'a call issued in the event’s conversation is not the organisation’s');

        self::assertSame(0, ProposingTool::$runs);
        self::assertSame('Ada’s Wedding', $this->reload($event)->getName());
    }

    #[Test]
    public function aCallIsRecordedAsThePersonWhoMadeIt(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));
        $args = ['eventId' => $event->getId()->toRfc4122()];

        $this->callTool(self::eventPath($event), 'get_event', $args);
        $this->callTool(self::eventPath($event), 'get_event', $args);

        self::assertResponseIsSuccessful();
        $call = $this->lastCall();
        self::assertSame(Actor::User, $call->getActorType());
        self::assertEquals($this->owner->getId(), $call->getActorId());
        self::assertSame([self::SESSION, self::CALL, 'get_event', $args, ToolCallOutcome::Answered], [$call->getSessionId(), $call->getCallId(), $call->getTool(), $call->getArguments(), $call->getOutcome()]);
        self::assertEquals($event->getId(), $call->getEventId());
        self::assertSame(2, self::em()->getRepository(AssistantToolCall::class)->count([]), 'the same call id sent again runs and is recorded again');
    }

    #[Test]
    public function aCallsArgumentsAreErasedWithItsConversationsTextAndTheRestIsKept(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));
        $this->callTool(self::eventPath($event), 'get_event', ['eventId' => $event->getId()->toRfc4122()]);
        self::em()->getConnection()->executeStatement("UPDATE assistant_tool_calls SET occurred_at = NOW() - INTERVAL '31 days'");

        self::service(InteractionEraser::class)->eraseDue();

        $call = $this->lastCall();
        self::assertNull($call->getArguments());
        self::assertNotNull($call->getArgumentsErasedAt());
        self::assertNull($call->getActorId());
        self::assertSame(['get_event', ToolCallOutcome::Answered, Actor::User], [$call->getTool(), $call->getOutcome(), $call->getActorType()]);
    }

    #[Test]
    public function tooManyCallsAreRefusedWithWhenToTryAgain(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->issueCall(self::eventPath($event));
        $this->client->disableReboot();
        self::getContainer()->set('limiter.assistant_tool_call', new RefusingRateLimiterFactory(new DateTimeImmutable('2099-10-26 14:34:10 UTC')));

        $body = $this->callTool(self::eventPath($event), 'get_event', ['eventId' => $event->getId()->toRfc4122()]);

        self::assertResponseStatusCodeSame(429);
        self::assertSame(ErrorCode::TooManyAttempts->type(), $body['type']);
        self::assertGreaterThan(0, (int) $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame('Too many assistant requests. Try again at 14:35 UTC.', $body['detail']);
    }

    #[Test]
    public function theConfiguredCallBudgetIsFortyRefillingAtTwentyAMinute(): void
    {
        $limiter = self::serviceById('limiter.assistant_tool_call', RateLimiterFactory::class)->create('a-single-person');

        $accepted = 0;
        while ($limiter->consume()->isAccepted() && $accepted < 500) {
            ++$accepted;
        }

        self::assertSame(40, $accepted);
    }

    #[Test]
    public function signedOutIsUnauthorisedAndAStrangerIsNotFound(): void
    {
        $event = $this->anEvent($this->organisation);
        $this->client->setServerParameter('HTTP_AUTHORIZATION', '');

        $this->client->request('GET', self::eventPath($event) . '?context=organiser');
        self::assertResponseStatusCodeSame(401);
        $this->callTool(self::eventPath($event), 'get_event', ['eventId' => $event->getId()->toRfc4122()]);
        self::assertResponseStatusCodeSame(401);

        $stranger = $this->account('stranger@example.com');
        self::onboard($stranger, withOrganisation: false);
        $this->signIn($stranger);

        foreach ([self::eventPath($event), $this->organisationPath()] as $path) {
            $this->client->request('GET', $path . '?context=organiser');
            self::assertResponseStatusCodeSame(404);
            self::assertSame(self::worded(ApiException::notFound('access.not_found')), $this->decode()['detail'] ?? null);
        }
    }

    private static function toolUnknown(string $tool): string
    {
        return self::worded(new ApiException(ErrorCode::BadRequest, 'assistant.tool_unknown', parameters: ['{tool}' => $tool]));
    }

    /** @return list<string> */
    private function listedTools(string $path, AssistantContext $context = AssistantContext::Organiser): array
    {
        $this->client->request('GET', $path . '?context=' . $context->value);
        self::assertResponseIsSuccessful();

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($this->decode()['data']['tools']), static fn (array $tool): string => $tool['name']);
    }

    /** An answer that asks for a call, so a call may then be made with its id. */
    private function issueCall(string $toolsPath, AssistantContext $context = AssistantContext::Organiser): void
    {
        $this->client->request('POST', Str\strip_suffix($toolsPath, '/tools') . '/chat', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'context' => $context->value,
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => '!tool get_event']],
        ]));

        self::assertResponseIsSuccessful();
    }

    /**
     * @param array<string, mixed> $args
     *
     * @return array<string, mixed>
     */
    private function callTool(string $toolsPath, string $name, array $args, string $session = self::SESSION, string $call = self::CALL): array
    {
        $this->client->request('POST', $toolsPath . '/call', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'sessionId' => $session,
            'callId' => $call,
            'name' => $name,
            'args' => [] === $args ? new stdClass() : $args,
        ]));

        return $this->decode();
    }

    /** @return array<string, mixed> */
    private function decode(): array
    {
        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function organisationPath(): string
    {
        return '/api/assistant/organisations/' . $this->organisation->getId()->toRfc4122() . '/tools';
    }

    private static function eventPath(Event $event): string
    {
        return '/api/assistant/events/' . $event->getId()->toRfc4122() . '/tools';
    }

    private function anEvent(Organisation $organisation): Event
    {
        $organisation = self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('no organisation');
        $lagos = new DateTimeZone('Africa/Lagos');
        $event = new Event($organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $lagos), new DateTimeImmutable('2027-03-06 22:00:00', $lagos), 'NGN');
        self::em()->persist($event);
        self::em()->flush();

        return $event;
    }

    private function anotherOrganisation(): Organisation
    {
        $founder = $this->account('founder@example.com');
        self::onboard($founder, withOrganisation: false);
        $organisation = self::service(OrganisationFounder::class)->found($founder, 'Other Events', 'NG', 'Africa/Lagos');
        self::em()->flush();

        return $organisation;
    }

    private function account(string $address): User
    {
        return self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
    }

    private function member(string $address): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }

    private function reload(Event $event): Event
    {
        self::em()->clear();

        return self::em()->find(Event::class, $event->getId()) ?? self::fail('no event');
    }

    private function lastCall(): AssistantToolCall
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantToolCall::class)->findOneBy([], ['occurredAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('no call recorded');
    }
}
