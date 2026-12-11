<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Availability;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\SystemPrompt;
use App\Enum\AssistantContext;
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

        if (Filesystem\is_file(self::sentRequestFile())) {
            Filesystem\delete_file(self::sentRequestFile());
        }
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

    private function chat(string $fixture, bool $withTools): Answer
    {
        $_ENV['ANTHROPIC_BASE_URL'] = Str\format('http://127.0.0.1:%d/%s', self::$port, $fixture);

        $assistant = new AnthropicAssistant(
            new Availability('anthropic', 'sk-synthetic', true),
            new SystemPrompt(new MockClock('2026-12-07 09:00:00')),
            new Logger('test', [$this->log]),
            'sk-synthetic',
            'claude-opus-5-5',
        );

        $tools = $withTools ? [
            new ToolDefinition('count_replies', 'Count the RSVP replies.', ['type' => 'object', 'properties' => ['answer' => ['type' => 'string']]]),
            new ToolDefinition('list_tables', 'List the tables.', ['type' => 'object', 'properties' => []]),
        ] : [];

        return $assistant->chat(new Ask(AssistantContext::cases()[0], [Turn::user('How many said yes?')], $tools));
    }

    /** @return array<string, mixed> */
    private function sentRequest(): array
    {
        return Json\typed(File\read(self::sentRequestFile()), Type\dict(Type\string(), Type\mixed()));
    }

    /** @return non-empty-string */
    private static function sentRequestFile(): string
    {
        return \sys_get_temp_dir() . '/anthropic-request-' . self::$port . '.json';
    }
}
