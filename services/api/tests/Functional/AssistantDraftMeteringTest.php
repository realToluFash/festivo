<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Model\Tokens;
use App\AI\Model\ToolDefinition;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolRegistry;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\Model\SubscriptionPeriod;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\AssistantToolCall;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AssistantContext;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\ProposalOutcome;
use App\Enum\SeededRole;
use App\Enum\ToolAccess;
use App\Enum\ToolCallOutcome;
use App\Enum\UsageKind;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\ProposingTool;
use App\Tests\Double\Assistant\RecordingAssistant;
use App\Tests\Double\Assistant\ScriptedDraftMeter;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A delivered proposal is the one chargeable unit, metered as one `ai_request`; a question, a failure and a proposal with every part left out are free, and nothing is left held (sc-3989). */
final class AssistantDraftMeteringTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'session-3989';

    private const string CALL = 'scripted_call_1';

    private const string ZONE = 'America/Los_Angeles';

    private User $owner;

    private Organisation $organisation;

    private Event $event;

    private string $periodStart;

    protected function setUp(): void
    {
        parent::setUp();
        ProposingTool::$runs = 0;
        ScriptedDraftMeter::$chargeFails = false;

        $this->owner = $this->account('owner@example.com');
        self::onboard($this->owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $this->owner->getId()]) ?? self::fail('no membership');
        $this->organisation = $membership->getOrganisation();
        $this->periodStart = new DateTimeImmutable('-2 days', new DateTimeZone('UTC'))->setTime(5, 0)->format('Y-m-d H:i:s');
        $connection = self::em()->getConnection();
        $connection->executeStatement('UPDATE subscriptions SET period_start = ? WHERE organisation_id = ?', [$this->periodStart, $this->organisationId()]);
        $connection->executeStatement('UPDATE organisations SET timezone = ? WHERE id = ?', [self::ZONE, $this->organisationId()]);
        self::em()->clear();
        $this->event = $this->anEvent('Ada’s Wedding');
        $this->signIn($this->owner);
    }

    #[Test]
    public function aQuestionIsFreeAndKeepsItsTokens(): void
    {
        $this->assistantAnswers(new RecordingAssistant('Forty guests.', inputTokens: 812, outputTokens: 34));

        $this->ask('How many guests are coming?');

        self::assertResponseIsSuccessful();
        $interaction = $this->lastInteraction();
        self::assertSame([812, 34], [$interaction->getInputTokens(), $interaction->getOutputTokens()]);
        self::assertFalse($interaction->hasDeliveredProposal());
        self::assertNull($interaction->getUsageRecordId());
        self::assertSame(0, $this->records());
    }

    #[Test]
    public function aRefusedOrFailedTurnIsFreeAndKeepsTheTokensTheProviderCounted(): void
    {
        $assistant = new RecordingAssistant(failure: new AssistantRefused('assistant.refused', tokens: new Tokens(640, 3)));
        $this->assistantAnswers($assistant);
        $this->ask('Write something unkind.');
        self::assertResponseStatusCodeSame(422);
        self::assertSame([640, 3], [$this->lastInteraction()->getInputTokens(), $this->lastInteraction()->getOutputTokens()]);

        $assistant->failure = new AssistantFailed('nothing usable', tokens: new Tokens(700, 0));
        $this->ask('And now?');
        self::assertResponseStatusCodeSame(500);
        self::assertSame([700, 0], [$this->lastInteraction()->getInputTokens(), $this->lastInteraction()->getOutputTokens()]);

        self::assertSame(0, $this->records());
        $this->assertNothingHeld();
    }

    #[Test]
    public function aBusyOrUnavailableTurnIsFree(): void
    {
        $this->ask('!busy');
        self::assertResponseStatusCodeSame(503);
        $this->ask('!fail');
        self::assertResponseStatusCodeSame(500);

        self::assertSame(0, $this->records());
        $this->assertNothingHeld();
    }

    #[Test]
    public function aProposalTakesAnIncludedDraftAndIsRecordedAgainstTheTurnThatAskedForIt(): void
    {
        $issuer = $this->issueCall();

        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        self::assertResponseIsSuccessful();
        $records = $this->recordRows();
        self::assertCount(1, $records);
        self::assertSame([$issuer->toRfc4122(), 1, 0], [$records[0]['idempotency_key'], $records[0]['included_quantity'], $records[0]['credits_taken']]);
        $interaction = $this->interaction($issuer);
        self::assertTrue($interaction->hasDeliveredProposal());
        self::assertSame($records[0]['id'], $interaction->getUsageRecordId()?->toRfc4122());
        self::assertSame(4, $this->drafting()['includedLeft']);
        $this->assertNothingHeld();
    }

    #[Test]
    public function withNoIncludedDraftLeftAProposalTakesTheCataloguesCreditsForOne(): void
    {
        $this->useIncludedDrafts(5);
        $this->credit($this->price() + 4);
        $this->issueCall();

        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        self::assertResponseIsSuccessful();
        self::assertSame([0, $this->price()], [$this->recordRows()[5]['included_quantity'], $this->recordRows()[5]['credits_taken']]);
        self::assertSame(4, $this->billing()['credit_balance']);
        $this->assertNothingHeld();
    }

    #[Test]
    public function aProposalThatProposesNothingIsCharged(): void
    {
        $this->issueCall();

        $body = $this->propose([]);

        self::assertResponseIsSuccessful();
        self::assertSame(['parts' => [], 'leftOut' => []], $body['data']['result']);
        self::assertSame(1, $this->records());
    }

    #[Test]
    public function aProposalWithEveryPartLeftOutIsFreeAndHoldsNothing(): void
    {
        $issuer = $this->issueCall();

        $this->propose([['eventId' => $this->eventId()], 'not a part']);

        self::assertResponseIsSuccessful();
        self::assertSame(0, $this->records());
        self::assertFalse($this->interaction($issuer)->hasDeliveredProposal());
        self::assertSame(5, $this->drafting()['includedLeft']);
        $this->assertNothingHeld();
    }

    #[Test]
    public function aProposeToolThatFailsIsFreeAndHoldsNothing(): void
    {
        $this->issueCall();

        $this->callTool('test_propose_and_save', ['eventId' => $this->eventId(), 'name' => 'Saved anyway']);

        self::assertResponseStatusCodeSame(500);
        self::assertSame(0, $this->records());
        $this->assertNothingHeld();
    }

    #[Test]
    public function aChargeThatFailsGivesTheHoldBack(): void
    {
        ScriptedDraftMeter::$chargeFails = true;
        $this->issueCall();

        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        self::assertResponseStatusCodeSame(500);
        self::assertSame(0, $this->records());
        $this->assertNothingHeld();
    }

    #[Test]
    public function theSameProposalSettledTwiceIsChargedOnce(): void
    {
        $issuer = $this->issueCall();

        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        self::assertResponseIsSuccessful();
        self::assertSame(1, $this->records());
        self::assertSame(4, $this->drafting()['includedLeft']);
        self::assertSame($this->recordRows()[0]['id'], $this->interaction($issuer)->getUsageRecordId()?->toRfc4122());
        $this->assertNothingHeld();
    }

    /** The first draft is held while it runs, so the second, started beside it, finds nothing left and is refused before its tool runs. */
    #[Test]
    public function twoDraftsWithOneDraftsWorthLeftChargeOneAndRefuseTheOther(): void
    {
        $this->useIncludedDrafts(5);
        $this->credit($this->price());
        $meter = self::service(DraftMeterInterface::class);
        $first = $meter->hold(Uuid::fromString($this->organisationId()));
        $this->issueCall();

        $body = $this->propose([['eventId' => $this->eventId(), 'name' => 'Second']]);
        $meter->charge($first, Uuid::v7());

        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::DraftingOff->type(), $body['type'] ?? null);
        self::assertSame(0, ProposingTool::$runs);
        self::assertSame(6, $this->records());
        self::assertSame(0, $this->billing()['credit_balance']);
        $this->assertNothingHeld();
    }

    #[Test]
    public function aProposeCallWithDraftingOffIsRefusedAndNothingRunsIsHeldOrCharged(): void
    {
        $this->useIncludedDrafts(5);
        $this->credit($this->price() - 1);
        $this->issueCall();

        $body = $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        self::assertResponseStatusCodeSame(403);
        self::assertSame(ErrorCode::DraftingOff->type(), $body['type'] ?? null);
        self::assertSame($this->backOn(), $body['backOn'] ?? null);
        self::assertMatchesRegularExpression('/^Drafting is off until \d{1,2} [A-Z][a-z]+( \d{4})?, or sooner if credits are added\.$/', Type\string()->coerce($body['detail'] ?? null));
        self::assertSame(0, ProposingTool::$runs);
        self::assertSame(5, $this->records());
        self::assertSame($this->price() - 1, $this->billing()['credit_balance']);
        self::assertSame(ToolCallOutcome::Refused, $this->lastCallOutcome());
        $this->assertNothingHeld();
    }

    #[Test]
    public function theRefusalIsWordedInThePersonsLanguage(): void
    {
        $this->useIncludedDrafts(5);
        $this->issueCall();

        $body = $this->callTool('test_propose_renames', ['renames' => '[]'], 'es');

        $translator = self::service(TranslatorInterface::class);
        self::assertResponseStatusCodeSame(403);
        self::assertNotSame($translator->trans(ErrorCode::DraftingOff->value, [], ErrorCode::DOMAIN, 'en'), $body['title'] ?? null);
        self::assertSame($translator->trans(ErrorCode::DraftingOff->value, [], ErrorCode::DOMAIN, 'es'), $body['title'] ?? null);
    }

    #[Test]
    public function withDraftingOffTheModelIsOfferedTheReadToolsOnlyAndQuestionsStillAnswer(): void
    {
        $assistant = new RecordingAssistant('Forty guests.');
        $this->assistantAnswers($assistant);
        $proposing = Vec\keys(Dict\filter(self::service(ToolRegistry::class)->all(), static fn (Tool $tool): bool => ToolAccess::Propose === $tool->declaration->access && $tool->isIn(AssistantContext::Organiser)));
        self::assertNotEmpty($proposing);

        $this->ask('How many guests?');
        $offered = Vec\map($assistant->asked?->tools ?? [], static fn (ToolDefinition $tool): string => $tool->name);
        self::assertContains('get_event', $offered);
        self::assertSame($proposing, Vec\values(Dict\intersect($offered, $proposing)));

        $this->useIncludedDrafts(5);
        $this->ask('How many guests now?');

        self::assertResponseIsSuccessful();
        self::assertSame(Vec\values(Dict\diff($offered, $proposing)), Vec\map($assistant->asked?->tools ?? [], static fn (ToolDefinition $tool): string => $tool->name));
    }

    #[Test]
    public function theToolsListsAnswerTheDraftingNumbersReadFreshOnEveryCall(): void
    {
        self::assertSame(['on' => true, 'includedLeft' => 5, 'includedTotal' => 5, 'creditsPerDraft' => $this->price(), 'creditsLeft' => 0, 'backOn' => null], $this->drafting());
        self::assertSame($this->drafting(), $this->drafting('/api/assistant/organisations/' . $this->organisationId() . '/tools'));

        $this->issueCall();
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);
        self::assertSame(4, $this->drafting()['includedLeft']);

        $this->useIncludedDrafts(4);
        self::assertSame(['on' => false, 'includedLeft' => 0, 'includedTotal' => 5, 'creditsPerDraft' => $this->price(), 'creditsLeft' => 0, 'backOn' => $this->backOn()], $this->drafting());

        $this->credit($this->price());
        self::assertSame(['on' => true, 'creditsLeft' => $this->price(), 'backOn' => null], Dict\select_keys($this->drafting(), ['on', 'creditsLeft', 'backOn']));
    }

    #[Test]
    public function theDayDraftsComeBackIsTheNextPeriodsFirstDayInTheOrganisationsTimeZone(): void
    {
        $end = SubscriptionPeriod::containing(new DateTimeImmutable($this->periodStart . ' UTC'), new DateTimeImmutable())->end;
        $this->useIncludedDrafts(5);

        self::assertSame($end->setTimezone(new DateTimeZone(self::ZONE))->format('Y-m-d'), $this->drafting()['backOn']);
        self::assertSame($end->modify('-1 day')->format('Y-m-d'), $this->drafting()['backOn'], '05:00 UTC is the evening before in Los Angeles');
    }

    #[Test]
    public function aPlanWithNoCapReadsUnlimitedNeverALargeNumber(): void
    {
        $this->includeDrafts('unlimited');

        self::assertSame(['on' => true, 'includedLeft' => 'unlimited', 'includedTotal' => 'unlimited'], Dict\select_keys($this->drafting(), ['on', 'includedLeft', 'includedTotal']));
    }

    #[Test]
    public function aProposalIsCountedInPlanAndBillingsAssistantDrafts(): void
    {
        $this->issueCall();
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        $this->client->request('GET', '/api/orgs/' . $this->organisationId() . '/billing/usage');

        self::assertResponseIsSuccessful();
        self::assertSame(['used' => 1, 'included' => 5, 'fromCredits' => 0], $this->decode()['assistantDrafts']);
    }

    #[Test]
    public function eachOutcomeIsRecordedAndTheLastOneIsKept(): void
    {
        $issuer = $this->issueCall();
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);
        self::assertNull($this->interaction($issuer)->getProposalOutcome(), 'a proposal nobody resolved keeps no outcome');

        foreach (ProposalOutcome::cases() as $outcome) {
            $this->resolve($issuer->toRfc4122(), $outcome->value);
            self::assertResponseStatusCodeSame(204, $outcome->value);
            self::assertSame($outcome, $this->interaction($issuer)->getProposalOutcome());
        }

        $this->resolve($issuer->toRfc4122(), ProposalOutcome::PartlyAccepted->value);
        $this->resolve($issuer->toRfc4122(), ProposalOutcome::StaleRefused->value);

        self::assertSame(ProposalOutcome::StaleRefused, $this->interaction($issuer)->getProposalOutcome());
        self::assertSame(1, $this->records(), 'an outcome never charges or refunds');
        self::assertSame(4, $this->drafting()['includedLeft']);
    }

    #[Test]
    public function anOutcomeForAnotherPersonOrForATurnWithNoProposalIsNotFound(): void
    {
        $issuer = $this->issueCall();
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);
        $question = $this->issueCall();

        $this->resolve($question->toRfc4122(), 'accepted');
        $noProposal = $this->problem();
        $this->resolve(Uuid::v7()->toRfc4122(), 'accepted');
        $unknown = $this->problem();
        $this->signIn($this->member('owner2@example.com'));
        $this->resolve($issuer->toRfc4122(), 'accepted');
        $someoneElse = $this->problem();

        self::assertResponseStatusCodeSame(404);
        self::assertSame($unknown, $noProposal);
        self::assertSame($unknown, $someoneElse);
        self::assertNull($this->interaction($issuer)->getProposalOutcome());
    }

    #[Test]
    public function anOutcomeThatIsNotOneOfTheFourIsRefused(): void
    {
        $issuer = $this->issueCall();
        $this->propose([['eventId' => $this->eventId(), 'name' => 'Ada and Tunde']]);

        $this->resolve($issuer->toRfc4122(), 'loved');

        self::assertResponseStatusCodeSame(422);
        self::assertNull($this->interaction($issuer)->getProposalOutcome());
    }

    private function assertNothingHeld(): void
    {
        self::assertSame(0, $this->billing()['credits_held'], 'credits held');
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne(
            "SELECT COALESCE(SUM(included_held), 0) FROM usage_totals WHERE organisation_id = ? AND kind = 'ai_request'",
            [$this->organisationId()],
        )), 'included drafts held');
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne(
            "SELECT COUNT(*) FROM usage_reservations WHERE organisation_id = ? AND kind = 'ai_request' AND released_at IS NULL AND included_held + credit_units_held > 0",
            [$this->organisationId()],
        )), 'open holds');
    }

    private function ask(string $question): void
    {
        $this->client->request('POST', '/api/assistant/events/' . $this->eventId() . '/chat', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode([
            'context' => 'organiser',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => $question]],
        ]));
    }

    /** @return Uuid the turn whose answer asked for the call */
    private function issueCall(): Uuid
    {
        $this->ask('!tool get_event');
        self::assertResponseIsSuccessful();

        return Uuid::fromString(Type\string()->coerce($this->decode()['data']['interactionId'] ?? null));
    }

    /**
     * @param list<mixed> $renames
     *
     * @return array<string, mixed>
     */
    private function propose(array $renames): array
    {
        return $this->callTool('test_propose_renames', ['renames' => Json\encode($renames)]);
    }

    /**
     * @param array<string, mixed> $args
     *
     * @return array<string, mixed>
     */
    private function callTool(string $name, array $args, string $locale = 'en'): array
    {
        $this->client->request('POST', '/api/assistant/events/' . $this->eventId() . '/tools/call', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => $locale], content: Json\encode([
            'sessionId' => self::SESSION,
            'callId' => self::CALL,
            'name' => $name,
            'args' => $args,
        ]));

        return $this->decode();
    }

    private function resolve(string $interactionId, string $outcome): void
    {
        $this->client->request('PUT', '/api/assistant/interactions/' . $interactionId . '/outcome', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['outcome' => $outcome]));
    }

    /** @return array<string, mixed> */
    private function drafting(?string $path = null): array
    {
        $this->client->request('GET', ($path ?? '/api/assistant/events/' . $this->eventId() . '/tools') . '?context=organiser');
        self::assertResponseIsSuccessful();

        return Type\dict(Type\string(), Type\mixed())->coerce($this->decode()['data']['drafting'] ?? null);
    }

    private function backOn(): string
    {
        return SubscriptionPeriod::containing(new DateTimeImmutable($this->periodStart . ' UTC'), new DateTimeImmutable())->end->setTimezone(new DateTimeZone(self::ZONE))->format('Y-m-d');
    }

    private function assistantAnswers(RecordingAssistant $assistant): void
    {
        $this->client->disableReboot();
        self::getContainer()->set(AssistantInterface::class, $assistant);
    }

    private function useIncludedDrafts(int $drafts): void
    {
        $meter = self::service(UsageMeter::class);

        for ($n = 0; $n < $drafts; ++$n) {
            $hold = $meter->reserve(Uuid::fromString($this->organisationId()), new MeteredUse(UsageKind::AiRequest));
            $meter->settle($hold->reservationId, 'earlier-draft-' . Uuid::v7()->toRfc4122(), new MeteredUse(UsageKind::AiRequest));
        }
    }

    private function includeDrafts(int|string $drafts): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('The first plans version is missing.');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $limits = Type\dict(Type\string(), Type\mixed())->coerce($terms['free']['limits']);
        $limits['ai_requests'] = ['kind' => 'metered', 'amount' => $drafts];
        $terms['free']['limits'] = $limits;
        $keeper = self::service(CatalogueKeeper::class);
        $keeper->moveSubscribers($keeper->publish(CataloguePart::Plans, new DateTimeImmutable()->format('Y-m-d'), $terms, 'Drafts with no cap, for a test', 'Ada at Soirely'), null, 'Drafts with no cap, for a test', 'Ada at Soirely');
        self::service(Entitlements::class)->forget(Uuid::fromString($this->organisationId()));
        self::em()->clear();
    }

    private function credit(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = credit_balance + ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisationId()],
        );
    }

    private function price(): int
    {
        return self::service(Catalogue::class)->unitCosts()->aiProposal;
    }

    /** @return array{credit_balance: int, credits_held: int} */
    private function billing(): array
    {
        return Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce(self::em()->getConnection()->fetchAssociative(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisationId()],
        ));
    }

    private function records(): int
    {
        return Iter\count($this->recordRows());
    }

    /** @return list<array{id: string, idempotency_key: string, included_quantity: int, credits_taken: int}> oldest first */
    private function recordRows(): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'idempotency_key' => Type\string(), 'included_quantity' => Type\int(), 'credits_taken' => Type\int()]))->coerce(self::em()->getConnection()->fetchAllAssociative(
            "SELECT id, idempotency_key, included_quantity, credits_taken FROM usage_records WHERE organisation_id = ? AND kind = 'ai_request' ORDER BY occurred_at, id",
            [$this->organisationId()],
        ));
    }

    private function lastInteraction(): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['id' => 'DESC']) ?? self::fail('no interaction');
    }

    private function interaction(Uuid $id): AssistantInteraction
    {
        self::em()->clear();

        return self::em()->find(AssistantInteraction::class, $id) ?? self::fail('no interaction');
    }

    private function lastCallOutcome(): ToolCallOutcome
    {
        self::em()->clear();

        return (self::em()->getRepository(AssistantToolCall::class)->findOneBy([], ['occurredAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('no call recorded'))->getOutcome();
    }

    /** @return array<string, mixed> */
    private function decode(): array
    {
        $content = (string) $this->client->getResponse()->getContent();

        return '' === $content ? [] : Json\typed($content, Type\dict(Type\string(), Type\mixed()));
    }

    /** @return array<string, mixed> the problem, less what differs on every answer */
    private function problem(): array
    {
        return Dict\filter_keys($this->decode(), static fn (string $key): bool => 'correlationId' !== $key);
    }

    private function organisationId(): string
    {
        return $this->organisation->getId()->toRfc4122();
    }

    private function eventId(): string
    {
        return $this->event->getId()->toRfc4122();
    }

    private function anEvent(string $name): Event
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $zone = new DateTimeZone(self::ZONE);
        $event = new Event($organisation, $name, EventType::Wedding, new DateTimeImmutable('2027-03-06 14:00:00', $zone), new DateTimeImmutable('2027-03-06 22:00:00', $zone), 'USD');
        self::em()->persist($event);
        self::em()->flush();

        return $event;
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
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Owner]) ?? self::fail('no role');
        self::em()->persist(new Membership($organisation, $user, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
