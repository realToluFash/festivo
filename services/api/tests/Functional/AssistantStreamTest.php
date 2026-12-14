<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\InteractionRecorder;
use App\AI\Interfaces\AskerConnectionInterface;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\ToolCall;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\EventType;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\ClosingConnection;
use App\Tests\Double\Assistant\ProposingTool;
use App\Tests\Double\Assistant\RecordingAssistant;
use App\Tests\Double\Assistant\ScriptedDraftMeter;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** With `Accept: text/event-stream` a turn streams as it is written, and Stop ends it; a stopped proposal is charged only when its `proposal` event went out before the Stop reached the server (sc-3988). */
final class AssistantStreamTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'session-3988';

    private const string CALL = 'call_3988';

    private Organisation $organisation;

    private Event $event;

    protected function setUp(): void
    {
        parent::setUp();
        ProposingTool::$runs = 0;
        ScriptedDraftMeter::$chargeFails = false;

        $owner = $this->account('owner@example.com');
        self::onboard($owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $owner->getId()]) ?? self::fail('no membership');
        $this->organisation = $membership->getOrganisation();
        $zone = new DateTimeZone('Europe/London');
        $this->event = new Event($this->organisation, 'Ada’s Wedding', EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $zone), new DateTimeImmutable('2027-03-06 22:00:00', $zone), 'GBP');
        self::em()->persist($this->event);
        self::em()->flush();
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($owner));
        $this->client->disableReboot();
    }

    #[Test]
    public function withoutTheHeaderTheAnswerIsJsonAsBefore(): void
    {
        $this->assistantAnswers(new RecordingAssistant('Forty guests are coming.', 812, 34));

        $this->ask('How many guests?', streamed: false);

        self::assertResponseIsSuccessful();
        self::assertResponseHeaderSame('Content-Type', 'application/json');
        $data = Type\shape(['data' => Type\dict(Type\string(), Type\mixed())])->coerce(Json\decode((string) $this->client->getResponse()->getContent()))['data'];
        self::assertSame(['text', 'toolCall', 'usage', 'resources', 'lookedAt', 'references', 'interactionId'], Vec\keys($data));
        self::assertSame('Forty guests are coming.', $data['text']);
    }

    #[Test]
    public function theTextStreamsAFragmentAtATimeThenLookedAtUsageAndDone(): void
    {
        $this->assistantAnswers(new RecordingAssistant('Forty guests are coming.', 812, 34));

        $this->ask('How many guests?');

        self::assertResponseIsSuccessful();
        self::assertStringStartsWith('text/event-stream', (string) $this->client->getResponse()->headers->get('Content-Type'));
        self::assertSame('no', $this->client->getResponse()->headers->get('X-Accel-Buffering'));
        $events = $this->events();
        self::assertSame(['text', 'text', 'text', 'text', 'looked_at', 'usage', 'done'], Vec\map($events, static fn (array $event): string => $event[0]));
        self::assertSame('Forty guests are coming.', Str\join(Vec\map(Vec\take($events, 4), static fn (array $event): string => Type\string()->coerce($event[1]['text'])), ''));
        self::assertSame(['inputTokens' => 812, 'outputTokens' => 34], $events[5][1]);
        $interaction = $this->lastInteraction();
        self::assertSame($interaction->getId()->toRfc4122(), $events[6][1]['interactionId']);
        self::assertSame(InteractionRecorder::ANSWERED, $interaction->getOutcome());
    }

    #[Test]
    public function aProposalArrivesWholeAfterTheTextAndBeforeLookedAt(): void
    {
        $this->assistantAnswers(new RecordingAssistant(call: new ToolCall('test_propose_renames', ['renames' => '[]'], self::CALL)));

        $this->ask('Rename it.');

        $events = $this->events();
        self::assertSame(['proposal', 'looked_at', 'usage', 'done'], Vec\map($events, static fn (array $event): string => $event[0]));
        self::assertSame(['toolCall' => ['name' => 'test_propose_renames', 'args' => ['renames' => '[]'], 'callId' => self::CALL]], $events[0][1]);
        self::assertSame(InteractionRecorder::TOOL_CALL, $this->lastInteraction()->getOutcome());
    }

    #[Test]
    public function stopEndsTheProviderCallAndRecordsTheTurnStoppedWithWhatWasShownAndItsTokens(): void
    {
        $this->assistantAnswers(new RecordingAssistant('Forty guests are coming.', 812, 34));
        $this->askerCloses(fromLook: 2);

        $this->ask('How many guests?');

        self::assertSame(['text', 'text'], Vec\map($this->events(), static fn (array $event): string => $event[0]));
        $interaction = $this->lastInteraction();
        self::assertSame(InteractionRecorder::STOPPED, $interaction->getOutcome());
        self::assertSame('Forty guests ', $interaction->getResponse());
        self::assertSame([812, 34], [$interaction->getInputTokens(), $interaction->getOutputTokens()]);
        self::assertFalse($interaction->hasDeliveredProposal());
    }

    #[Test]
    public function aStreamThatDropsPartWayIsRecordedStoppedWithItsQuestionAndSendsNoDone(): void
    {
        $this->assistantAnswers(new RecordingAssistant('Forty guests are coming.'));
        $this->askerCloses(fromLook: 1);

        $this->ask('How many guests?');

        self::assertSame(['text'], Vec\map($this->events(), static fn (array $event): string => $event[0]));
        $interaction = $this->lastInteraction();
        self::assertSame(InteractionRecorder::STOPPED, $interaction->getOutcome());
        self::assertSame('How many guests?', $interaction->getUserPrompt());
    }

    #[Test]
    public function aTurnStoppedBeforeItsProposalEventChargesNothingAndKeepsItsTokens(): void
    {
        $this->assistantAnswers(new RecordingAssistant(inputTokens: 900, outputTokens: 120, call: new ToolCall('test_propose_renames', [], self::CALL)));
        $this->askerCloses(fromLook: 1);

        $this->ask('Rename it.');

        $interaction = $this->lastInteraction();
        self::assertSame(InteractionRecorder::STOPPED, $interaction->getOutcome());
        self::assertNull($interaction->getToolCallId());
        self::assertSame([900, 120], [$interaction->getInputTokens(), $interaction->getOutputTokens()]);

        $this->propose();

        self::assertResponseStatusCodeSame(400);
        self::assertSame(0, ProposingTool::$runs);
        self::assertSame(0, $this->charges());
    }

    #[Test]
    public function aTurnStoppedAfterItsProposalEventIsChargedOnce(): void
    {
        $this->assistantAnswers(new RecordingAssistant(inputTokens: 900, outputTokens: 120, call: new ToolCall('test_propose_renames', [], self::CALL)));
        $this->askerCloses(fromLook: 2);

        $this->ask('Rename it.');

        self::assertSame(['proposal', 'looked_at', 'usage', 'done'], Vec\map($this->events(), static fn (array $event): string => $event[0]));
        $issuer = $this->lastInteraction();
        self::assertSame(InteractionRecorder::STOPPED, $issuer->getOutcome());
        self::assertSame(self::CALL, $issuer->getToolCallId());

        $this->propose();
        $this->propose();

        self::assertResponseIsSuccessful();
        self::assertSame(1, $this->charges());
        self::assertTrue($this->interaction($issuer)->hasDeliveredProposal());
    }

    #[Test]
    public function aFailureOnceStreamingIsAnErrorEventWithTheProblemTheJsonWouldHaveHad(): void
    {
        $this->ask('!refuse');

        $events = $this->events();
        self::assertSame(['error'], Vec\map($events, static fn (array $event): string => $event[0]));
        self::assertSame(422, $events[0][1]['status']);
        self::assertSame(InteractionRecorder::REFUSED, $this->lastInteraction()->getOutcome());
    }

    #[Test]
    public function theStandInWritesItsReplyAWordAtATime(): void
    {
        $this->ask('Hello there');

        $events = $this->events();
        $last = $events[Iter\count($events) - 1];
        self::assertGreaterThan(3, Iter\count($events));
        self::assertSame('done', $last[0]);
        self::assertSame($last[1]['text'], Str\join(Vec\filter_nulls(Vec\map($events, static fn (array $event): ?string => 'text' === $event[0] ? Type\string()->coerce($event[1]['text']) : null)), ''));
    }

    private function ask(string $question, bool $streamed = true): void
    {
        $this->client->request('POST', '/api/assistant/events/' . $this->event->getId()->toRfc4122() . '/chat', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => $streamed ? 'text/event-stream' : 'application/json',
        ], content: Json\encode([
            'context' => 'organiser',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => $question]],
        ]));
    }

    private function propose(): void
    {
        $this->client->request('POST', '/api/assistant/events/' . $this->event->getId()->toRfc4122() . '/tools/call', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'sessionId' => self::SESSION,
            'callId' => self::CALL,
            'name' => 'test_propose_renames',
            'args' => ['renames' => Json\encode([['eventId' => $this->event->getId()->toRfc4122(), 'name' => 'Ada and Tunde']])],
        ]));
    }

    /** @return list<array{string, array<string, mixed>}> each event's name and data, in the order sent */
    private function events(): array
    {
        $frames = Regex\split(Str\trim($this->client->getInternalResponse()->getContent()), "/\n\n/");

        return Vec\filter_nulls(Vec\map($frames, static function (string $frame): ?array {
            $named = Regex\first_match($frame, "/^event: (?<name>[a-z_]+)\ndata: (?<data>.*)$/s", Regex\capture_groups(['name', 'data']));

            return null === $named ? null : [$named['name'], Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($named['data']))];
        }));
    }

    private function assistantAnswers(RecordingAssistant $assistant): void
    {
        self::getContainer()->set(AssistantInterface::class, $assistant);
    }

    private function askerCloses(int $fromLook): void
    {
        self::getContainer()->set(AskerConnectionInterface::class, new ClosingConnection($fromLook));
    }

    private function charges(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne(
            "SELECT count(*) FROM usage_records WHERE organisation_id = ? AND kind = 'ai_request'",
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function lastInteraction(): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['id' => 'DESC']) ?? self::fail('no interaction');
    }

    private function interaction(AssistantInteraction $interaction): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->find(AssistantInteraction::class, $interaction->getId()) ?? self::fail('no interaction');
    }

    private function account(string $address): User
    {
        return self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
    }
}
