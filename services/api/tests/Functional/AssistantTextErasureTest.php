<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\InteractionEraser;
use App\AI\Interfaces\FloorPlanFilesInterface;
use App\Entity\AssistantInteraction;
use App\Entity\AssistantToolCall;
use App\Enum\Actor;
use App\Enum\AssistantContext;
use App\Enum\ToolCallOutcome;
use App\Tests\ApiTestCase;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\MockClock;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

/** sc-127459: what was said to the model is kept for 30 days, or until its event or organisation is erased, then only the counts remain. */
final class AssistantTextErasureTest extends ApiTestCase
{
    private EntityManagerInterface $em;

    protected function setUp(): void
    {
        parent::setUp();
        $this->em = self::service(EntityManagerInterface::class);
    }

    #[Test]
    public function aThirtyOneDayOldTurnIsErasedAndATwentyNineDayOldOneIsNot(): void
    {
        $old = $this->aTurn(daysAgo: 31);
        $recent = $this->aTurn(daysAgo: 29);

        $this->runTheJob();

        self::assertErased($this->reload($old));
        self::assertWhole($this->reload($recent));
    }

    #[Test]
    public function anErasedTurnKeepsEverythingButTheText(): void
    {
        $organisation = Uuid::v7();
        $event = Uuid::v7();
        $turn = $this->aTurn(daysAgo: 31, organisation: $organisation, event: $event);
        $before = $this->metadataOf($this->reload($turn));

        $this->runTheJob();

        $erased = $this->reload($turn);
        self::assertErased($erased);
        self::assertSame($before, $this->metadataOf($erased));
        self::assertSame(1200, $erased->getInputTokens());
        self::assertSame(340, $erased->getOutputTokens());
        self::assertEquals($organisation, $erased->getOrganisationId());
        self::assertEquals($event, $erased->getEventId());
    }

    #[Test]
    public function aSecondRunChangesNothingAndKeepsTheFirstErasureTime(): void
    {
        $turn = $this->aTurn(daysAgo: 31);
        $this->runTheJob();
        $first = $this->reload($turn)->getTextErasedAt();
        $this->em->getConnection()->executeStatement(
            'UPDATE assistant_interactions SET text_erased_at = :then WHERE id = :id',
            ['then' => '2026-01-01 03:52:00', 'id' => $turn->toRfc4122()],
        );

        self::assertSame(0, self::service(InteractionEraser::class)->eraseDue());
        self::assertNotNull($first);
        self::assertEquals(new DateTimeImmutable('2026-01-01 03:52:00'), $this->reload($turn)->getTextErasedAt());
    }

    #[Test]
    public function anEventsErasureClearsItsTurnsWhateverTheirAgeAndLeavesAnotherEventsWhole(): void
    {
        $organisation = Uuid::v7();
        $erasedEvent = Uuid::v7();
        $otherEvent = Uuid::v7();
        $fresh = $this->aTurn(daysAgo: 0, organisation: $organisation, event: $erasedEvent);
        $older = $this->aTurn(daysAgo: 10, organisation: $organisation, event: $erasedEvent);
        $other = $this->aTurn(daysAgo: 0, organisation: $organisation, event: $otherEvent);
        $noEvent = $this->aTurn(daysAgo: 0, organisation: $organisation);

        self::assertSame(2, self::service(InteractionEraser::class)->eraseForEvent($erasedEvent));

        self::assertErased($this->reload($fresh));
        self::assertErased($this->reload($older));
        self::assertWhole($this->reload($other));
        self::assertWhole($this->reload($noEvent));
    }

    #[Test]
    public function anOrganisationsErasureClearsAllItsTurnsAndNoOtherOrganisations(): void
    {
        $erasedOrganisation = Uuid::v7();
        $otherOrganisation = Uuid::v7();
        $aboutAnEvent = $this->aTurn(daysAgo: 0, organisation: $erasedOrganisation, event: Uuid::v7());
        $aboutNoEvent = $this->aTurn(daysAgo: 3, organisation: $erasedOrganisation);
        $other = $this->aTurn(daysAgo: 0, organisation: $otherOrganisation);
        $unfiled = $this->aTurn(daysAgo: 0);

        self::assertSame(2, self::service(InteractionEraser::class)->eraseForOrganisation($erasedOrganisation));

        self::assertErased($this->reload($aboutAnEvent));
        self::assertErased($this->reload($aboutNoEvent));
        self::assertWhole($this->reload($other));
        self::assertWhole($this->reload($unfiled));
    }

    #[Test]
    public function theJobClearsTheActorOfEveryOverdueRowAndKeepsAnEarlierErasureTime(): void
    {
        $actor = Uuid::v7();
        $unerased = $this->aTurnBy($actor, '-31 days');
        $erasedBefore = $this->aTurnBy($actor, '-60 days', erasedAt: '2026-01-01 03:52:00');
        $anonymous = $this->aTurnBy(null, '-60 days', erasedAt: '2026-01-02 03:52:00');
        $labelOnly = $this->aTurnBy(null, '-60 days', erasedAt: '2026-01-03 03:52:00', label: 'Ada Obi');
        $recent = $this->aTurnBy($actor, '-29 days');
        $call = $this->aCallBy($actor, '-31 days');
        $callErasedBefore = $this->aCallBy($actor, '-60 days', erasedAt: '2026-01-01 03:52:00');
        $recentCall = $this->aCallBy($actor, '-29 days');

        $this->runTheJob();

        $cleared = ['actor_id' => null, 'actor_label' => null];
        self::assertSame($cleared, $this->identityOf($unerased));
        self::assertErased($this->reload($unerased));
        self::assertSame($cleared, $this->identityOf($erasedBefore));
        self::assertEquals(new DateTimeImmutable('2026-01-01 03:52:00'), $this->reload($erasedBefore)->getTextErasedAt());
        self::assertSame($cleared, $this->identityOf($anonymous));
        self::assertEquals(new DateTimeImmutable('2026-01-02 03:52:00'), $this->reload($anonymous)->getTextErasedAt());
        self::assertSame($cleared, $this->identityOf($labelOnly));
        self::assertEquals(new DateTimeImmutable('2026-01-03 03:52:00'), $this->reload($labelOnly)->getTextErasedAt());
        self::assertSame(['actor_id' => $actor->toRfc4122(), 'actor_label' => 'Ada Obi'], $this->identityOf($recent));
        self::assertWhole($this->reload($recent));

        self::assertNull($this->reloadCall($call)->getActorId());
        self::assertNull($this->reloadCall($call)->getArguments());
        self::assertNotNull($this->reloadCall($call)->getArgumentsErasedAt());
        self::assertNull($this->reloadCall($callErasedBefore)->getActorId());
        self::assertEquals(new DateTimeImmutable('2026-01-01 03:52:00'), $this->reloadCall($callErasedBefore)->getArgumentsErasedAt());
        self::assertEquals($actor, $this->reloadCall($recentCall)->getActorId());
        self::assertSame(['guest' => 'Ada Obi'], $this->reloadCall($recentCall)->getArguments());

        self::assertSame(0, self::service(InteractionEraser::class)->eraseDue(), 'a retry finds nothing left to clear');
    }

    #[Test]
    public function aRowExactlyThirtyDaysOldKeepsItsActorAndOneASecondOlderDoesNot(): void
    {
        $actor = Uuid::v7();
        $now = new DateTimeImmutable('2026-12-24 03:52:00');
        $boundary = $this->aTurnBy($actor, '2026-11-24 03:52:00');
        $boundaryCall = $this->aCallBy($actor, '2026-11-24 03:52:00');
        $older = $this->aTurnBy($actor, '2026-11-24 03:51:59');
        $olderCall = $this->aCallBy($actor, '2026-11-24 03:51:59');

        self::assertSame(2, new InteractionEraser($this->em, new MockClock($now), self::service(FloorPlanFilesInterface::class))->eraseDue());

        self::assertSame(['actor_id' => $actor->toRfc4122(), 'actor_label' => 'Ada Obi'], $this->identityOf($boundary));
        self::assertWhole($this->reload($boundary));
        self::assertEquals($actor, $this->reloadCall($boundaryCall)->getActorId());
        self::assertSame(['actor_id' => null, 'actor_label' => null], $this->identityOf($older));
        self::assertNull($this->reloadCall($olderCall)->getActorId());
    }

    #[Test]
    public function aTurnErasedEarlyWithItsEventLosesItsActorOnceItIsThirtyDaysOld(): void
    {
        $actor = Uuid::v7();
        $event = Uuid::v7();
        $turn = $this->aTurn(daysAgo: 10, event: $event);
        $this->update('assistant_interactions', $turn, ['actor_id' => $actor->toRfc4122(), 'actor_label' => 'Ada Obi']);

        self::service(InteractionEraser::class)->eraseForEvent($event);
        self::assertSame(['actor_id' => $actor->toRfc4122(), 'actor_label' => 'Ada Obi'], $this->identityOf($turn));

        $this->update('assistant_interactions', $turn, ['occurred_at' => new DateTimeImmutable('-31 days')->format('Y-m-d H:i:s')]);
        self::assertSame(1, self::service(InteractionEraser::class)->eraseDue());
        self::assertSame(['actor_id' => null, 'actor_label' => null], $this->identityOf($turn));
    }

    private function aTurnBy(?Uuid $actor, string $at, ?string $erasedAt = null, ?string $label = null): Uuid
    {
        $turn = $this->aTurn(daysAgo: 0);
        $this->update('assistant_interactions', $turn, [
            'occurred_at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s'),
            'actor_id' => $actor?->toRfc4122(),
            'actor_label' => $label ?? (null === $actor ? null : 'Ada Obi'),
        ]);

        if (null !== $erasedAt) {
            $this->update('assistant_interactions', $turn, ['system_prompt' => null, 'user_prompt' => null, 'resource_context' => null, 'response' => null, 'text_erased_at' => $erasedAt]);
        }

        return $turn;
    }

    private function aCallBy(Uuid $actor, string $at, ?string $erasedAt = null): Uuid
    {
        $call = new AssistantToolCall(Actor::User, $actor, 'session-abc', 'call-1', Uuid::v7(), null, 'move_guest', ['guest' => 'Ada Obi'], ToolCallOutcome::Answered);
        $this->em->persist($call);
        $this->em->flush();
        $this->update('assistant_tool_calls', $call->getId(), ['occurred_at' => new DateTimeImmutable($at)->format('Y-m-d H:i:s')]);

        if (null !== $erasedAt) {
            $this->update('assistant_tool_calls', $call->getId(), ['arguments' => null, 'arguments_erased_at' => $erasedAt]);
        }

        return $call->getId();
    }

    /** @param array<string, ?string> $columns */
    private function update(string $table, Uuid $id, array $columns): void
    {
        $this->em->getConnection()->update($table, $columns, ['id' => $id->toRfc4122()]);
    }

    /** @return array<string, mixed>|false */
    private function identityOf(Uuid $id): array|false
    {
        return $this->em->getConnection()->fetchAssociative('SELECT actor_id, actor_label FROM assistant_interactions WHERE id = :id', ['id' => $id->toRfc4122()]);
    }

    private function reloadCall(Uuid $id): AssistantToolCall
    {
        $this->em->clear();
        $call = $this->em->find(AssistantToolCall::class, $id);
        self::assertInstanceOf(AssistantToolCall::class, $call);

        return $call;
    }

    private function aTurn(int $daysAgo, ?Uuid $organisation = null, ?Uuid $event = null): Uuid
    {
        $turn = new AssistantInteraction(
            actorType: Actor::System,
            actorId: null,
            actorLabel: null,
            sessionId: 'session-abc',
            organisationId: $organisation,
            eventId: $event,
            context: 'organiser',
            usageFeature: 'assistant.organiser',
            provider: 'scripted',
            model: 'scripted-1',
            locale: 'en',
            outcome: 'answered',
            systemPrompt: 'You are the assistant inside Soirely',
            userPrompt: 'Is Ada Obi seated with her mother?',
            resourceContext: 'Guest: Ada Obi, table 4',
            toolsOffered: ['move_guest'],
            toolCalled: 'move_guest',
            response: 'Ada Obi is at table 4.',
            inputTokens: 1200,
            outputTokens: 340,
            promptVersion: AssistantContext::Organiser->promptVersion(),
        );
        $this->em->persist($turn);
        $this->em->flush();
        $this->em->getConnection()->executeStatement(
            'UPDATE assistant_interactions SET occurred_at = :at WHERE id = :id',
            ['at' => new DateTimeImmutable("-{$daysAgo} days")->format('Y-m-d H:i:s'), 'id' => $turn->getId()->toRfc4122()],
        );

        return $turn->getId();
    }

    private function runTheJob(): void
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:erase-assistant-text'));
        $tester->execute([]);
        $tester->assertCommandIsSuccessful();
    }

    private function reload(Uuid $id): AssistantInteraction
    {
        $this->em->clear();
        $turn = $this->em->find(AssistantInteraction::class, $id);
        self::assertInstanceOf(AssistantInteraction::class, $turn);

        return $turn;
    }

    /** @return array<string, mixed> */
    private function metadataOf(AssistantInteraction $turn): array
    {
        return [
            'occurredAt' => $turn->getOccurredAt()->format(\DATE_ATOM),
            'actorType' => $turn->getActorType(),
            'sessionId' => $turn->getSessionId(),
            'context' => $turn->getContext(),
            'usageFeature' => $turn->getUsageFeature(),
            'provider' => $turn->getProvider(),
            'model' => $turn->getModel(),
            'locale' => $turn->getLocale(),
            'outcome' => $turn->getOutcome(),
            'toolsOffered' => $turn->getToolsOffered(),
            'toolCalled' => $turn->getToolCalled(),
            'inputTokens' => $turn->getInputTokens(),
            'outputTokens' => $turn->getOutputTokens(),
            'promptVersion' => $turn->getPromptVersion(),
        ];
    }

    private static function assertErased(AssistantInteraction $turn): void
    {
        self::assertNull($turn->getSystemPrompt());
        self::assertNull($turn->getUserPrompt());
        self::assertNull($turn->getResourceContext());
        self::assertNull($turn->getResponse());
        self::assertNotNull($turn->getTextErasedAt());
        self::assertSame(AssistantContext::Organiser->promptVersion(), $turn->getPromptVersion());
    }

    private static function assertWhole(AssistantInteraction $turn): void
    {
        self::assertSame('You are the assistant inside Soirely', $turn->getSystemPrompt());
        self::assertSame('Is Ada Obi seated with her mother?', $turn->getUserPrompt());
        self::assertSame('Guest: Ada Obi, table 4', $turn->getResourceContext());
        self::assertSame('Ada Obi is at table 4.', $turn->getResponse());
        self::assertNull($turn->getTextErasedAt());
    }
}
