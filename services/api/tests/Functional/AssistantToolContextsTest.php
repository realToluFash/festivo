<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ReadOnlyGuard;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolRegistry;
use App\AI\Tool\ToolRunner;
use App\AI\Tool\ToolScope;
use App\Domain\User\UserRegistrar;
use App\Entity\Membership;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\ToolAccess;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Tests\ApiTestCase;
use App\Tests\Double\Assistant\ContextlessProposingTool;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** A tool names its contexts on its own declaration, and the server resolves each context's tools from them (sc-77). */
final class AssistantToolContextsTest extends ApiTestCase
{
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    #[Test]
    public function aClassesContextCoversEveryToolInIt(): void
    {
        $tool = $this->tool('test_in_class_context');

        self::assertSame([AssistantContext::Organiser], $tool->contexts);
        self::assertTrue($tool->isIn(AssistantContext::Organiser));
    }

    #[Test]
    public function aMethodsContextsAddToItsClasssRatherThanReplacingThem(): void
    {
        $tool = $this->tool('test_in_own_context');

        self::assertSame([AssistantContext::Organiser, AssistantContext::EnquiryEvent], $tool->contexts);
        self::assertTrue($tool->isIn(AssistantContext::Organiser));
        self::assertTrue($tool->isIn(AssistantContext::EnquiryEvent));
    }

    /** Aimed at the context filter in ToolRunner::available: a method naming the second context beside its class's is listed in both, and its class's other tool in its class's alone (sc-77). */
    #[Test]
    public function eachContextListsItsOwnToolsAndAMethodsContextAddsTheSecond(): void
    {
        $runner = self::service(ToolRunner::class);
        $scope = $this->ownersScope();

        self::assertArrayHasKey('test_in_own_context', $runner->available($scope, AssistantContext::Organiser));
        self::assertArrayHasKey('test_in_own_context', $runner->available($scope, AssistantContext::EnquiryEvent));
        self::assertArrayHasKey('test_in_class_context', $runner->available($scope, AssistantContext::Organiser));
        self::assertArrayNotHasKey('test_in_class_context', $runner->available($scope, AssistantContext::EnquiryEvent));
    }

    /** A tool declared in one context is not run in the other: its call there is refused as a tool that does not exist (sc-77). */
    #[Test]
    public function aToolInOneContextIsRefusedInTheOtherAsAnUnknownOne(): void
    {
        $runner = self::service(ToolRunner::class);
        $scope = $this->ownersScope();

        self::assertArrayNotHasKey('propose_event', $runner->available($scope, AssistantContext::Organiser));

        try {
            $runner->run($scope, AssistantContext::EnquiryEvent, 'test_in_class_context', [], 'en');
            self::fail('a tool ran in a context it does not name');
        } catch (ApiException $e) {
            self::assertSame('assistant.tool_unknown', $e->getMessage());
            self::assertSame(['{tool}' => 'test_in_class_context'], $e->parameters);
        }
    }

    #[Test]
    public function aReadToolNamingNoContextIsInEveryContext(): void
    {
        foreach (['get_event', 'test_read_that_writes'] as $name) {
            $tool = $this->tool($name);
            self::assertSame(ToolAccess::Read, $tool->declaration->access);
            self::assertSame([], $tool->contexts, $name);

            foreach (AssistantContext::cases() as $context) {
                self::assertTrue($tool->isIn($context), "{$name} in {$context->value}");
            }
        }
    }

    #[Test]
    public function aProposeToolNamingNoContextFailsWhenTheToolsAreRead(): void
    {
        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('The propose tool "test_propose_anywhere" names no context.');

        new ToolRegistry([new ContextlessProposingTool()])->all();
    }

    #[Test]
    public function aContextWithNoToolsListsNoneAndRefusesEveryCall(): void
    {
        $runner = new ToolRunner(
            new ToolRegistry([]),
            self::service(MembershipDirectoryInterface::class),
            self::service(EntityManagerInterface::class),
            self::service(ReadOnlyGuard::class),
            self::service(ProposalChecker::class),
        );
        $scope = $this->ownersScope();

        self::assertNotSame([], self::service(ToolRunner::class)->available($scope, AssistantContext::Organiser), 'the owner holds every permission');
        self::assertSame([], $runner->available($scope, AssistantContext::Organiser));

        try {
            $runner->run($scope, AssistantContext::Organiser, 'get_event', [], 'en');
            self::fail('a call in a context with no tools ran');
        } catch (ApiException $e) {
            self::assertSame(ErrorCode::BadRequest, $e->errorCode);
            self::assertSame('assistant.tool_unknown', $e->getMessage());
            self::assertSame(['{tool}' => 'get_event'], $e->parameters);
        }
    }

    /** The doc's table names each context's tools, read and propose apart; the suite's own tools are left out of both sides. */
    #[Test]
    public function theArchitectureDocListsExactlyEachContextsTools(): void
    {
        $documented = self::documented();
        $tools = Dict\filter(self::service(ToolRegistry::class)->all(), static fn (Tool $tool): bool => !Str\starts_with($tool->declaredOn(), 'App\\Tests\\'));

        self::assertSame(Vec\map(AssistantContext::cases(), static fn (AssistantContext $c): string => $c->value), Vec\keys($documented));

        foreach (AssistantContext::cases() as $context) {
            $held = Dict\filter($tools, static fn (Tool $tool): bool => $tool->isIn($context));
            $named = static fn (ToolAccess $access): array => Vec\sort(Vec\keys(Dict\filter($held, static fn (Tool $tool): bool => $access === $tool->declaration->access)));

            self::assertSame($named(ToolAccess::Read), $documented[$context->value]['read'], "{$context->value}: Tools");
            self::assertSame($named(ToolAccess::Propose), $documented[$context->value]['propose'], "{$context->value}: May propose");
        }
    }

    /** @return array<string, array{read: list<string>, propose: list<string>}> by context, from the table under "The contexts and their prompts" */
    private static function documented(): array
    {
        $doc = File\read('/docs/architecture/assistant.md');
        $section = Str\after($doc, '## The contexts and their prompts') ?? self::fail('no contexts section');
        $rows = Vec\filter(Str\split($section, "\n"), static fn (string $line): bool => Str\starts_with($line, '|'));
        $cells = static fn (string $row): array => Vec\map(Str\split(Str\trim($row, '|'), '|'), Str\trim(...));
        $header = $cells($rows[0] ?? self::fail('no table'));
        [$context, $read, $propose] = Vec\map(['Context', 'Tools', 'May propose'], static fn (string $title): int => Vec\keys(Dict\filter($header, static fn (string $cell): bool => $title === $cell))[0] ?? self::fail("no {$title} column"));
        $names = static fn (string $cell): array => Vec\sort(Vec\map(Regex\every_match($cell, '/`([a-z_]+)`/') ?? [], static fn (array $match): string => $match[1]));
        $documented = [];

        foreach (Vec\slice($rows, 2) as $row) {
            $row = $cells($row);
            $documented[Str\trim($row[$context], '`')] = ['read' => $names($row[$read]), 'propose' => $names($row[$propose])];
        }

        return $documented;
    }

    private function tool(string $name): Tool
    {
        return self::service(ToolRegistry::class)->named($name) ?? self::fail("no tool {$name}");
    }

    private function ownersScope(): ToolScope
    {
        $owner = self::service(UserRegistrar::class)->register('owner@example.com', 'Owner', self::PASSWORD)->user;
        self::onboard($owner);
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $owner->getId()]) ?? self::fail('no membership');

        return new ToolScope($owner, $membership->getOrganisation()->getId(), null);
    }
}
