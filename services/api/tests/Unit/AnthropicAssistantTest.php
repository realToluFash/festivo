<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Availability;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\SystemPrompt;
use App\Enum\AssistantContext;
use App\Enum\Effort;
use App\Integrations\Anthropic\AnthropicAssistant;
use App\Tests\Traits\RunsReplayServer;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Filesystem;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\MockClock;

final class AnthropicAssistantTest extends TestCase
{
    use RunsReplayServer;

    private static int $port;

    private TestHandler $log;

    public static function setUpBeforeClass(): void
    {
        self::$port = self::startReplay(\dirname(__DIR__) . '/Fixtures/AnthropicAnswers/replay.php');
    }

    public static function tearDownAfterClass(): void
    {
        self::stopReplay();
    }

    protected function setUp(): void
    {
        $this->log = new TestHandler();
    }

    protected function tearDown(): void
    {
        unset($_ENV['ANTHROPIC_BASE_URL']);

        foreach ([self::sentRequestFile(), self::sentRequestsFile()] as $file) {
            if (Filesystem\is_file($file)) {
                Filesystem\delete_file($file);
            }
        }
    }

    /** sc-3987: the setting is the context's, not the installation's. */
    #[Test]
    public function theRequestNamesTheSettingsModelAndEffort(): void
    {
        $this->chat('text', withTools: false, setting: new Setting('claude-sonnet-5-5', Effort::Low, 20));

        self::assertSame('claude-sonnet-5-5', $this->sentRequest()['model'] ?? null);
        self::assertSame(['effort' => 'low'], $this->sentRequest()['output_config'] ?? null);
    }

    /** The SDK's own retries would hold a 529 back from the fallback (sc-3987, "Decided, 21 Oct"). */
    #[Test]
    public function anOverloadIsSentOnceAndCarriesTheProvidersRetryAfter(): void
    {
        try {
            $this->chat('overloaded_later', withTools: false);
            self::fail('it answered');
        } catch (AssistantUnavailable $e) {
            self::assertSame('17', $e->retryAfter);
        }

        self::assertCount(1, $this->sentRequests());
    }

    #[Test]
    public function anAttemptPastItsTimeoutIsUnavailable(): void
    {
        $started = \microtime(true);

        try {
            $this->chat('slow', withTools: false, setting: new Setting('claude-haiku-5-5', Effort::Medium, 1));
            self::fail('it waited for the answer');
        } catch (AssistantUnavailable) {
        }

        self::assertLessThan(2.5, \microtime(true) - $started);
        self::assertCount(1, $this->sentRequests());
    }

    /** A cache entry belongs to one model, so the fallback's request carries the marker as the primary's does (sc-3987). */
    #[Test]
    public function thePrimaryAndTheFallbackMarkTheSameCacheablePrefix(): void
    {
        $context = AssistantContext::Organiser;
        $this->chat('text', withTools: false, setting: Setting::primary($context));
        $this->chat('text', withTools: false, setting: Setting::fallback($context));

        $marks = Vec\map($this->sentRequests(), static fn (array $request): mixed => Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($request['system'] ?? []),
            static fn (array $block): mixed => $block['cache_control'] ?? null,
        ));

        self::assertCount(2, $marks);
        self::assertSame($marks[0], $marks[1]);
        self::assertContains(['type' => 'ephemeral', 'ttl' => '5m'], $marks[0]);
    }

    #[Test]
    public function aRequestOfferingToolsAsksForAtMostOneCall(): void
    {
        $this->chat('one_call', withTools: true);

        self::assertSame(['type' => 'auto', 'disable_parallel_tool_use' => true], $this->sentRequest()['tool_choice'] ?? null);
    }

    #[Test]
    public function aRequestOfferingNoToolsSendsNoToolChoice(): void
    {
        $this->chat('text', withTools: false);

        self::assertArrayNotHasKey('tool_choice', $this->sentRequest());
        self::assertArrayNotHasKey('tools', $this->sentRequest());
    }

    #[Test]
    public function aSecondToolCallIsDroppedAndNamedInAWarning(): void
    {
        $answer = $this->chat('two_calls', withTools: true);

        self::assertSame('count_replies', $answer->toolCall?->name);
        self::assertSame('toolu_01SyntheticFirst0000000', $answer->toolCall->callId);
        self::assertSame(['answer' => 'yes'], $answer->toolCall->args);

        $warnings = $this->log->getRecords();
        self::assertCount(1, $warnings);
        self::assertSame(Level::Warning, $warnings[0]->level);
        self::assertSame(
            [['name' => 'list_tables', 'id' => 'toolu_01SyntheticSecond000000']],
            $warnings[0]->context['dropped'] ?? null,
        );
    }

    /** @return iterable<string, array{string, bool}> */
    public static function singleAnswers(): iterable
    {
        yield 'one tool call' => ['one_call', true];
        yield 'a text answer' => ['text', false];
    }

    #[Test]
    #[DataProvider('singleAnswers')]
    public function aSingleAnswerLogsNothing(string $fixture, bool $isToolCall): void
    {
        $answer = $this->chat($fixture, withTools: true);

        self::assertSame($isToolCall, $answer->isToolCall());
        self::assertSame([], $this->log->getRecords());
    }

    private function chat(string $fixture, bool $withTools, ?Setting $setting = null): Answer
    {
        $_ENV['ANTHROPIC_BASE_URL'] = Str\format('http://127.0.0.1:%d/%s', self::$port, $fixture);

        $assistant = new AnthropicAssistant(
            new Availability('anthropic', 'sk-synthetic', true),
            new SystemPrompt(new MockClock('2026-12-07 09:00:00')),
            new Logger('test', [$this->log]),
            'sk-synthetic',
        );

        $tools = $withTools ? [
            new ToolDefinition('count_replies', 'Count the RSVP replies.', ['type' => 'object', 'properties' => ['answer' => ['type' => 'string']]]),
            new ToolDefinition('list_tables', 'List the tables.', ['type' => 'object', 'properties' => []]),
        ] : [];

        return $assistant->chat(new Ask(AssistantContext::cases()[0], [Turn::user('How many said yes?')], $tools), $setting ?? Setting::primary(AssistantContext::cases()[0]));
    }

    /** @return array<string, mixed> */
    private function sentRequest(): array
    {
        return Json\typed(File\read(self::sentRequestFile()), Type\dict(Type\string(), Type\mixed()));
    }

    /** @return list<array<string, mixed>> */
    private function sentRequests(): array
    {
        return Vec\map(
            Vec\filter(Str\split(File\read(self::sentRequestsFile()), "\n"), static fn (string $line): bool => '' !== $line),
            static fn (string $line): array => Json\typed($line, Type\dict(Type\string(), Type\mixed())),
        );
    }

    /** @return non-empty-string */
    private static function sentRequestsFile(): string
    {
        return \sys_get_temp_dir() . '/anthropic-requests-' . self::$port . '.jsonl';
    }

    /** @return non-empty-string */
    private static function sentRequestFile(): string
    {
        return \sys_get_temp_dir() . '/anthropic-request-' . self::$port . '.json';
    }
}
