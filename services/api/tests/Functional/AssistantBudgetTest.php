<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ToolRegistry;
use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Budget\Assistant\BudgetAssistant;
use App\Domain\Budget\Assistant\BudgetLookup;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AssistantInteraction;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\AssistantContext;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\EventType;
use App\Enum\MembershipStatus;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\PromptSection;
use App\Enum\ProposalOutcome;
use App\Enum\SeededRole;
use App\Repository\CatalogueVersionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use DateTimeZone;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final class AssistantBudgetTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string SESSION = 'session-108';

    private User $owner;

    private User $asker;

    private Organisation $organisation;

    private string $target;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@bloom.events', 'Harriet Cole');
        $this->asker = $this->owner;
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Bloom Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->target = $this->newEvent('Autumn wedding', 'wedding', '2027-10-09');
    }

    protected function tearDown(): void
    {
        self::service(WithholdingMembershipDirectory::class)->restore();
        parent::tearDown();
    }

    #[Test]
    public function theBudgetCarriesCostsAndCountsAndNoVendorPaymentOrGuest(): void
    {
        $this->line($this->target, 'Wedding breakfast', 'catering', 'per_head', rate: '68');
        $this->line($this->target, 'Venue hire', 'venue', 'fixed', amount: '4500');

        $body = $this->chat('What is in the budget?', [$this->uri('/budget'), $this->uri('/budget/history')]);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(['the budget', 'no past budgets'], $body['data']['lookedAt']);
        $section = $this->lastPrompt();
        self::assertStringContainsString('"name": "Wedding breakfast"', $section);
        self::assertStringContainsString('"guestsInvited": 0', $section);
        self::assertStringNotContainsString('clientPrice', $section, 'no margin on a plan without margin');
    }

    #[Test]
    public function marginReachesThePromptOnlyWithBudgetMargin(): void
    {
        $this->plan(Plan::Enterprise);
        $this->line($this->target, 'Wedding breakfast', 'catering', 'per_head', rate: '68');

        $this->chat('What is in the budget?', [$this->uri('/budget')]);
        self::assertSame(200, $this->statusCode());
        self::assertStringContainsString('"markupPercent"', $this->lastPrompt());
        self::assertStringContainsString('"clientPrice"', $this->lastPrompt());

        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::BudgetMargin);
        self::mockTime(new DateTimeImmutable('2027-03-01T10:05:00Z'));
        $this->chat('What is in the budget?', [$this->uri('/budget')], 'session-108-withheld');
        self::assertSame(200, $this->statusCode());
        self::assertStringNotContainsString('markupPercent', $this->lastPrompt());
        self::assertStringNotContainsString('clientPrice', $this->lastPrompt());
    }

    #[Test]
    public function eachResourceIsNotFoundAlikeWithoutBudgetReadInAnotherOrganisationAndForAMissingEvent(): void
    {
        $elsewhere = $this->theirGala();

        foreach (['/budget', '/budget/history'] as $path) {
            $bodies = [];
            $bodies[] = $this->chat('Read it', ['soirely://events/' . $elsewhere . $path]);
            $bodies[] = $this->chat('Read it', ['soirely://events/' . Uuid::v7()->toRfc4122() . $path]);
            self::service(WithholdingMembershipDirectory::class)->withhold(Permission::BudgetRead);
            $bodies[] = $this->chat('Read it', [$this->uri($path)]);
            self::service(WithholdingMembershipDirectory::class)->restore();

            self::assertSame(404, $this->statusCode());
            self::assertCount(1, Vec\unique(Vec\map($bodies, static fn (array $body): string => Json\encode(Dict\filter_keys($body, static fn (string $key): bool => !Iter\contains(['instance', 'correlationId'], $key))))), $path);
        }
    }

    #[Test]
    public function historyCountsConcludedEventsOfThisTypeAndCurrencyAndEveryTypeForOther(): void
    {
        $this->concluded('Spring wedding', 'wedding', '2026-04-11', ['Photographer' => '1800']);
        $this->concluded('Summer gala', 'gala', '2026-06-11', ['Photographer' => '900']);
        $this->concluded('Naira wedding', 'wedding', '2026-07-11', ['Photographer' => '500000'], 'NGN');

        self::assertSame(["1\u{00A0}past budget"], $this->chat('Read it', [$this->uri('/budget/history')])['data']['lookedAt']);

        $other = $this->newEvent('A gathering', 'other', '2027-11-01');
        self::assertSame(["2\u{00A0}past budgets"], $this->chat('Read it', ['soirely://events/' . $other . '/budget/history'], event: $other)['data']['lookedAt']);
    }

    #[Test]
    public function aLeadsHistoryCountsOnlyTheEventsTheyLead(): void
    {
        $led = $this->concluded('Led wedding', 'wedding', '2026-05-09', ['Photographer' => '1800']);
        $this->concluded('Bello wedding', 'wedding', '2026-06-13', ['Photographer' => '900', 'Cake' => '300']);
        $lead = $this->member('lead@bloom.events', 'Lee Ade');
        self::onEvent($lead, $this->target, EventRole::Lead);
        self::onEvent($lead, $led, EventRole::Lead);
        $this->asker = $lead;

        self::assertSame(["1\u{00A0}past budget"], $this->chat('Read it', [$this->uri('/budget/history')])['data']['lookedAt']);
        $parts = $this->draft([
            ['name' => 'Photographer', 'category' => 'photography', 'basis' => 'fixed', 'rate' => '1'],
            ['name' => 'Cake', 'category' => 'catering', 'basis' => 'fixed', 'rate' => '250'],
        ])['parts'];

        self::assertSame(
            [['1800.00', BudgetAssistant::HISTORY, 1, 'Led wedding'], ['250.00', BudgetAssistant::GUESS, 0, '']],
            Vec\map($parts, static fn (array $part): array => [$part['rate'], $part['source'], $part['events'], $part['fromEvent']]),
        );
    }

    #[Test]
    public function withoutVendorsThereIsNoHistoryAndEveryLineIsAGuess(): void
    {
        $this->concluded('Spring wedding', 'wedding', '2026-04-11', ['Photographer' => '1800']);
        self::assertSame(["1\u{00A0}past budget"], $this->chat('Read it', [$this->uri('/budget/history')])['data']['lookedAt']);

        $this->dropVendorsFromThePlan();

        self::assertSame(['no past budgets'], $this->chat('Read it', [$this->uri('/budget/history')], 'session-108-no-vendors')['data']['lookedAt']);
        $parts = $this->draft([['name' => 'Photographer', 'category' => 'photography', 'basis' => 'fixed', 'rate' => '1500']], 'session-108-no-vendors-draft')['parts'];
        self::assertSame([['1500.00', BudgetAssistant::GUESS, 0]], Vec\map($parts, static fn (array $part): array => [$part['rate'], $part['source'], $part['events']]));
    }

    #[Test]
    public function aLineFromThreeOrFourEventsTakesTheirMedianAndFromTwoTheMostRecent(): void
    {
        $this->concluded('One', 'wedding', '2026-01-10', ['Photographer' => '1500', 'Cake' => '300']);
        $this->concluded('Two', 'wedding', '2026-02-10', ['Photographer' => '1900', 'Cake' => '410']);
        $this->concluded('Three', 'wedding', '2026-03-10', ['Photographer' => '1700']);

        $parts = $this->draft([
            ['name' => ' photographer ', 'category' => 'photography', 'basis' => 'fixed', 'rate' => '99'],
            ['name' => 'Cake', 'category' => 'catering', 'basis' => 'fixed', 'rate' => '1'],
            ['name' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180.50'],
        ])['parts'];

        self::assertSame([
            ['name' => 'photographer', 'category' => 'photography', 'basis' => 'fixed', 'rate' => '1700.00', 'source' => BudgetAssistant::HISTORY, 'events' => 3, 'fromEvent' => '', 'low' => '1500.00', 'high' => '1900.00'],
            ['name' => 'Cake', 'category' => 'catering', 'basis' => 'fixed', 'rate' => '410.00', 'source' => BudgetAssistant::HISTORY, 'events' => 2, 'fromEvent' => 'Two', 'low' => '300.00', 'high' => '410.00'],
            ['name' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180.50', 'source' => BudgetAssistant::GUESS, 'events' => 0, 'fromEvent' => '', 'low' => '', 'high' => ''],
        ], $parts);

        $this->concluded('Four', 'wedding', '2026-04-10', ['Photographer' => '1800']);
        self::assertSame('1750.00', $this->draft([['name' => 'Photographer', 'category' => 'photography', 'basis' => 'fixed', 'rate' => '1']], 'session-108-again')['parts'][0]['rate']);
    }

    #[Test]
    public function aDuplicateALineSentTwiceAZeroRateAStaffHourLineAndAMenuLineAreLeftOutWithTheirReasons(): void
    {
        $this->line($this->target, 'Wedding breakfast', 'catering', 'per_head', rate: '68');

        $result = $this->draft([
            ['name' => 'WEDDING BREAKFAST', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '70'],
            ['name' => 'Favours', 'category' => 'other', 'basis' => 'per_head', 'rate' => '0'],
            ['name' => 'Corkage', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '4.555'],
            ['name' => 'Bar staff', 'category' => 'staffing', 'basis' => 'per_staff_hour', 'rate' => '15'],
            ['name' => '', 'category' => 'staffing', 'basis' => 'per_staff_hour'],
            ['name' => 'Wedding menu', 'category' => 'catering', 'basis' => 'from_menu', 'rate' => '40'],
            ['name' => 'Canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '12'],
            ['name' => ' canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '14'],
        ]);

        self::assertSame([['Canapés', '12.00']], Vec\map($result['parts'], static fn (array $part): array => [$part['name'], $part['rate']]));
        self::assertSame(
            [self::reason(BudgetAssistant::ALREADY_IN_BUDGET), self::reason(ProposalChecker::INCOMPLETE), self::reason(ProposalChecker::INCOMPLETE), self::reason(BudgetAssistant::STAFF_RATES), self::reason(BudgetAssistant::STAFF_RATES), self::reason(BudgetAssistant::FROM_MENU), self::reason(BudgetAssistant::ALREADY_IN_DRAFT)],
            Vec\map($result['leftOut'], static fn (array $out): string => $out['reason']),
        );
    }

    #[Test]
    public function costChangeIsOfferedInEveryAreaOfAnEventAndNotInAnEnquiry(): void
    {
        foreach (['organiser', 'overview', 'seating', 'messages', 'schedule', 'budget'] as $context) {
            self::assertContains(BudgetLookup::COST_CHANGE, $this->toolsIn($context), $context);
        }

        $costing = self::service(ToolRegistry::class)->named(BudgetLookup::COST_CHANGE) ?? self::fail('no cost_change');
        self::assertFalse($costing->isIn(AssistantContext::EnquiryEvent));
    }

    #[Test]
    public function aCostQuestionWithoutBudgetReadIsAnsweredThatTheBudgetCannotBeSeen(): void
    {
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::BudgetRead);
        self::assertNotContains(BudgetLookup::COST_CHANGE, $this->toolsIn('organiser'));

        $this->as($this->asker, 'POST', '/api/assistant/events/' . $this->target . '/chat', [
            'context' => 'organiser',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => '¿Cuánto cuesta invitar a 20 personas más?']],
        ], ['HTTP_ACCEPT_LANGUAGE' => 'es']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $answer = self::service(TranslatorInterface::class)->trans('assistant.cost_no_read', [], null, 'es');
        self::assertStringContainsString(PromptSection::CostWithoutBudget->filled(['answer' => $answer]), $this->lastPrompt());

        self::service(WithholdingMembershipDirectory::class)->restore();
        $this->as($this->asker, 'POST', '/api/assistant/events/' . $this->target . '/chat', [
            'context' => 'organiser',
            'sessionId' => self::SESSION,
            'messages' => [['role' => 'user', 'content' => 'What would 20 more guests cost?']],
        ]);

        self::assertStringNotContainsString($answer, $this->lastPrompt());
    }

    #[Test]
    public function aProposeCallIsRefusedWithBudgetReadAloneAndFromTheAppAndNothingIsCharged(): void
    {
        self::service(WithholdingMembershipDirectory::class)->withhold(Permission::BudgetManage);
        $tools = $this->as($this->owner, 'GET', '/api/assistant/events/' . $this->target . '/tools?context=budget');
        self::assertNotContains('propose_budget_lines', Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($tools['data']['tools'] ?? null), static fn (array $tool): string => $tool['name']));
        self::assertContains('cost_change', Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($tools['data']['tools'] ?? null), static fn (array $tool): string => $tool['name']));
        self::service(WithholdingMembershipDirectory::class)->restore();

        $this->chat('!tool cost_change', [], headers: ['HTTP_X_DEVICE_ID' => 'install-0123456789abcdef']);
        $this->call('propose_budget_lines', ['eventId' => $this->target, 'lines' => '[]'], ['HTTP_X_DEVICE_ID' => 'install-0123456789abcdef']);

        self::assertSame(400, $this->statusCode());
        self::assertSame('Budgets are drafted on the web.', $this->last()['detail'] ?? null);
        self::assertSame(0, Iter\count(Vec\filter(self::em()->getRepository(AssistantInteraction::class)->findAll(), static fn (AssistantInteraction $interaction): bool => $interaction->hasDeliveredProposal())));
    }

    #[Test]
    public function anAcceptIsAuditedAsThePersonAndTheAssistantAndAChangeSinceRefusesTheNextAsStale(): void
    {
        $this->draft([
            ['name' => 'Canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '12'],
            ['name' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180'],
        ]);
        $canapes = $this->accept(['label' => 'Canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '12', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $interaction = self::em()->getRepository(AssistantInteraction::class)->findOneBy(['sessionId' => self::SESSION], ['occurredAt' => 'ASC']) ?? self::fail('no interaction');
        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['subjectId' => $canapes, 'action' => 'budget_line.added']) ?? self::fail('no audit');
        self::assertSame(Actor::User, $entry->getActorType());
        self::assertEquals($this->owner->getId(), $entry->getActorId());
        self::assertEquals($interaction->getId(), $entry->getAssistantProposedIn());

        $this->line($this->target, 'Wedding cake', 'catering', 'fixed', amount: '350');
        $this->accept(['label' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180', 'currency' => 'GBP']);

        self::assertSame(409, $this->statusCode());
        self::assertSame(ErrorCode::BudgetChangedSinceDraft->type(), $this->last()['type'] ?? null);
        self::assertSame(['Wedding cake'], Vec\map(Type\vec(Type\dict(Type\string(), Type\string()))->coerce($this->last()['added'] ?? null), static fn (array $added): string => $added['label']));
        self::em()->clear();
        self::assertSame(ProposalOutcome::StaleRefused, (self::em()->find(AssistantInteraction::class, $interaction->getId()) ?? self::fail('gone'))->getProposalOutcome());
    }

    #[Test]
    public function undoingAnAcceptThroughTheDraftDoesNotStaleIt(): void
    {
        $this->draft([
            ['name' => 'Canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '12'],
            ['name' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180'],
        ]);
        $canapes = $this->accept(['label' => 'Canapés', 'category' => 'catering', 'basis' => 'per_head', 'rate' => '12', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $this->as($this->owner, 'DELETE', '/api/events/' . $this->target . '/budget/lines/' . $canapes, headers: ['HTTP_ASSISTANT_CALL_ID' => 'scripted_call_1']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        $this->accept(['label' => 'Generator', 'category' => 'hire', 'basis' => 'per_day', 'rate' => '180', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aCostQuestionIsSc86sAnswerWithWhatWasAsked(): void
    {
        $this->line($this->target, 'Wedding breakfast', 'catering', 'per_head', rate: '68');
        $whatIf = $this->as($this->owner, 'POST', '/api/events/' . $this->target . '/budget/what-if', ['changes' => [['change' => 'guests', 'by' => 20]]]);

        $result = $this->ask('cost_change', ['eventId' => $this->target, 'guests' => 20]);

        self::assertTrue($result['costed']);
        self::assertSame($whatIf, Dict\filter_keys($result, static fn (string $key): bool => !Iter\contains(['costed', 'asked'], $key)));
        self::assertSame(['guests' => 20, 'tables' => 0, 'staff_hours' => 0, 'days' => 0], $result['asked']['changes']);
    }

    #[Test]
    public function aCostQuestionSc86CannotTakeIsAnsweredWithNoFigure(): void
    {
        self::assertSame(['costed' => false, 'reason' => 'unmatched'], $this->ask('cost_change', ['eventId' => $this->target, 'other' => true]));
        self::assertSame(['costed' => false, 'reason' => 'unmatched'], $this->ask('cost_change', ['eventId' => $this->target, 'guests' => -5]));
        self::assertSame(['costed' => false, 'reason' => 'too_large', 'change' => 'tables', 'most' => 100_000], $this->ask('cost_change', ['eventId' => $this->target, 'tables' => 100_001]));
        self::assertSame(['costed' => false, 'reason' => 'below_zero', 'change' => 'days', 'count' => 1], $this->ask('cost_change', ['eventId' => $this->target, 'days' => -2]));
    }

    /** @param list<array<string, string>> $lines
     *  @return array{parts: list<array<string, mixed>>, leftOut: list<array{part: mixed, reason: string}>} */
    private function draft(array $lines, string $session = self::SESSION): array
    {
        $result = $this->ask('propose_budget_lines', ['eventId' => $this->target, 'lines' => Json\encode($lines)], $session);

        return Type\shape(['parts' => Type\vec(Type\dict(Type\string(), Type\mixed())), 'leftOut' => Type\vec(Type\shape(['part' => Type\mixed(), 'reason' => Type\string()]))])->coerce($result);
    }

    /** @param array<string, mixed> $args
     *  @return array<string, mixed> */
    private function ask(string $tool, array $args, string $session = self::SESSION): array
    {
        $this->chat('!tool ' . $tool, [], $session);
        $body = $this->call($tool, $args, [], $session);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        return Type\dict(Type\string(), Type\mixed())->coerce($body['data']['result'] ?? null);
    }

    /** @param array<string, string> $line */
    private function accept(array $line): string
    {
        $answer = $this->as($this->asker, 'POST', '/api/events/' . $this->target . '/budget/lines', $line, ['HTTP_ASSISTANT_CALL_ID' => 'scripted_call_1']);

        return Type\string()->coerce($answer['line']['id'] ?? '');
    }

    /**
     * @param list<string>          $resources
     * @param array<string, string> $headers
     *
     * @return array<string, mixed>
     */
    private function chat(string $question, array $resources, string $session = self::SESSION, array $headers = [], ?string $event = null): array
    {
        return $this->as($this->asker, 'POST', '/api/assistant/events/' . ($event ?? $this->target) . '/chat', [
            'context' => 'budget',
            'sessionId' => $session,
            'messages' => [['role' => 'user', 'content' => $question]],
            'resources' => $resources,
        ], $headers);
    }

    /**
     * @param array<string, mixed>  $args
     * @param array<string, string> $headers
     *
     * @return array<string, mixed>
     */
    private function call(string $tool, array $args, array $headers = [], string $session = self::SESSION): array
    {
        return $this->as($this->asker, 'POST', '/api/assistant/events/' . $this->target . '/tools/call', [
            'sessionId' => $session,
            'callId' => 'scripted_call_1',
            'name' => $tool,
            'args' => $args,
        ], $headers);
    }

    /** @return list<string> the names of the tools this context offers the owner on the event */
    private function toolsIn(string $context): array
    {
        $tools = $this->as($this->owner, 'GET', '/api/assistant/events/' . $this->target . '/tools?context=' . $context);

        return Vec\map(Type\vec(Type\shape(['name' => Type\string()], true))->coerce($tools['data']['tools'] ?? null), static fn (array $tool): string => $tool['name']);
    }

    private function lastPrompt(): string
    {
        self::em()->clear();
        $interaction = self::em()->getRepository(AssistantInteraction::class)->findOneBy([], ['occurredAt' => 'DESC']) ?? self::fail('no interaction');

        return $interaction->getSystemPrompt() ?? '';
    }

    private function uri(string $path): string
    {
        return 'soirely://events/' . $this->target . $path;
    }

    /** @param array<string, string> $fixed a cost's name and what was paid for it, one paid quote each */
    private function concluded(string $name, string $type, string $on, array $fixed, string $currency = 'GBP'): string
    {
        $eventId = $this->newEvent($name, $type, $on, $currency);

        foreach ($fixed as $label => $paid) {
            $category = 'Photographer' === $label ? 'photography' : 'catering';
            $line = $this->line($eventId, $label, $category, 'fixed', amount: $paid, currency: $currency);
            $quote = $this->quote($eventId, $this->vendor($label . ' ' . $name, $category), $paid, [$line], $currency);
            $this->paid($eventId, $this->payment($eventId, $quote, $paid, $currency), $paid, $currency);
        }

        $event = self::em()->find(Event::class, $eventId) ?? self::fail('no event');
        $event->end($event->getEndsAt());
        self::em()->flush();

        return $eventId;
    }

    private function plan(Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test moves the plan.');
        self::em()->flush();
    }

    private function dropVendorsFromThePlan(): void
    {
        $first = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19') ?? self::fail('no catalogue');
        $terms = Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($first->getTerms());
        $terms['free']['features'] = Vec\values(Vec\filter(Type\vec(Type\string())->coerce($terms['free']['features']), static fn (string $feature): bool => 'vendors' !== $feature));
        $keeper = self::service(CatalogueKeeper::class);
        $version = $keeper->publish(CataloguePart::Plans, '2027-03-01', $terms, 'Vendors off Free, for a test', 'Ada at Soirely');
        $keeper->moveSubscribers($version, null, 'A downgrade, for a test', 'Ada at Soirely');
        self::em()->clear();
    }

    private function member(string $address, string $name): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();

        return $user;
    }

    private function theirGala(): string
    {
        $founder = $this->account('founder@other.events', 'Other Founder');
        $organisation = self::service(OrganisationFounder::class)->found($founder, 'Other Events', 'GB', 'Europe/London');
        $london = new DateTimeZone('Europe/London');
        $event = new Event($organisation, 'Their gala', EventType::Gala, new DateTimeImmutable('2027-05-01 14:00', $london), new DateTimeImmutable('2027-05-01 23:00', $london), 'GBP');
        self::em()->persist($event);
        self::em()->flush();

        return $event->getId()->toRfc4122();
    }

    private function line(string $eventId, string $label, string $category, string $basis, ?string $rate = null, ?string $amount = null, string $currency = 'GBP'): string
    {
        $body = ['label' => $label, 'category' => $category, 'basis' => $basis, 'currency' => $currency, ...null === $rate ? [] : ['rate' => $rate], ...null === $amount ? [] : ['amount' => $amount]];
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/budget/lines', $body);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['line' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['line']['id'];
    }

    private function vendor(string $name, string $category): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/vendors', ['name' => $name, 'category' => $category]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['id' => Type\string()], true)->coerce($answer['vendor'] ?? null)['id'];
    }

    /** @param list<string> $lineIds */
    private function quote(string $eventId, string $vendorId, string $amount, array $lineIds, string $currency): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/budget/quotes', ['vendorId' => $vendorId, 'covers' => 'Everything agreed', 'amount' => $amount, 'currency' => $currency, 'quotedOn' => '2027-02-20', 'lineIds' => $lineIds]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['quote' => Type\shape(['id' => Type\string()], true)], true)->coerce($answer)['quote']['id'];
    }

    private function payment(string $eventId, string $quoteId, string $amount, string $currency): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/budget/quotes/' . $quoteId . '/payments', ['description' => 'Deposit', 'amount' => $amount, 'currency' => $currency, 'dueOn' => '2027-03-10']);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\shape(['quote' => Type\shape(['payments' => Type\vec(Type\shape(['id' => Type\string()], true))], true)], true)->coerce($answer)['quote']['payments'][0]['id'];
    }

    private function paid(string $eventId, string $paymentId, string $amount, string $currency): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $eventId . '/budget/payments/' . $paymentId . '/paid', ['amount' => $amount, 'currency' => $currency, 'paidOn' => '2027-03-01']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function newEvent(string $name, string $type, string $on, string $currency = 'GBP', ?string $in = null): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . ($in ?? $this->organisation->getId()->toRfc4122()) . '/events', [
            'name' => $name,
            'type' => $type,
            'startsAt' => $on . 'T14:00',
            'endsAt' => $on . 'T23:00',
            'timeZone' => 'Europe/London',
            'currency' => $currency,
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, string> $headers
     *  @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null, array $headers = []): array
    {
        self::em()->clear();
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            ...$headers,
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

    private static function reason(string $key): string
    {
        return self::service(TranslatorInterface::class)->trans($key, [], null, 'en');
    }
}
