<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Availability;
use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\Turn;
use App\AI\SystemPrompt;
use App\Enum\AssistantContext;
use App\Integrations\Anthropic\AnthropicAssistant;
use App\Tests\Traits\RunsReplayServer;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use Psr\Log\NullLogger;
use Symfony\Component\Clock\MockClock;
use Throwable;

final class AgentGatewayContractTest extends TestCase
{
    use RunsReplayServer;

    private static int $port;

    public static function setUpBeforeClass(): void
    {
        self::$port = self::startReplay(\dirname(__DIR__) . '/Fixtures/AgentGateway/replay.php');
    }

    public static function tearDownAfterClass(): void
    {
        self::stopReplay();
    }

    protected function tearDown(): void
    {
        unset($_ENV['ANTHROPIC_BASE_URL']);
    }

    /** @return iterable<string, array{string, class-string<Throwable>|null}> */
    public static function pairs(): iterable
    {
        yield 'text' => ['text', null];
        yield 'tool use' => ['tool_use', null];
        yield 'tool result sent back' => ['tool_result', null];
        yield 'max tokens' => ['max_tokens', null];
        yield 'refusal' => ['refusal', AssistantRefused::class];
        yield 'malformed request, 400' => ['malformed', AssistantFailed::class];
        yield 'streaming asked for, 400' => ['stream', AssistantFailed::class];
        yield 'wrong key, 401' => ['authentication', AssistantFailed::class];
        yield 'worker failed, 500' => ['worker_failed', AssistantUnavailable::class];
        yield 'pool full, 529' => ['overloaded', AssistantUnavailable::class];
    }

    /** @param class-string<Throwable>|null $throws */
    #[Test]
    #[DataProvider('pairs')]
    public function theGatewaysAnswerBecomesWhatAnthropicsWould(string $pair, ?string $throws): void
    {
        $fromAnthropic = $this->outcome($pair, 'anthropic');
        $fromGateway = $this->outcome($pair, 'gateway');

        if (null !== $throws) {
            self::assertInstanceOf($throws, $fromAnthropic);
            self::assertInstanceOf($throws, $fromGateway);

            return;
        }

        self::assertInstanceOf(Answer::class, $fromAnthropic);
        self::assertInstanceOf(Answer::class, $fromGateway);
        self::assertSame($fromAnthropic->isToolCall(), $fromGateway->isToolCall());
        self::assertSame($fromAnthropic->toolCall?->name, $fromGateway->toolCall?->name);
        self::assertSame($fromAnthropic->toolCall?->args, $fromGateway->toolCall?->args);
        self::assertSame(null === $fromAnthropic->text, null === $fromGateway->text);
        self::assertGreaterThan(0, $fromGateway->tokens->input);
        self::assertGreaterThan(0, $fromGateway->tokens->output);
    }

    #[Test]
    public function aToolCallKeepsTheGatewaysCallId(): void
    {
        $answer = $this->outcome('tool_use', 'gateway');

        self::assertInstanceOf(Answer::class, $answer);
        self::assertStringStartsWith('toolu_', (string) $answer->toolCall?->callId);
    }

    private function outcome(string $pair, string $side): Answer|Throwable
    {
        $_ENV['ANTHROPIC_BASE_URL'] = Str\format('http://127.0.0.1:%d/%s/%s', self::$port, $pair, $side);

        $assistant = new AnthropicAssistant(
            new Availability('anthropic', 'sk-synthetic', true),
            new SystemPrompt(new MockClock('2026-10-21 09:00:00')),
            new NullLogger(),
            'sk-synthetic',
        );

        try {
            return $assistant->chat(new Ask(AssistantContext::cases()[0], [Turn::user('How many said yes?')]), Setting::primary(AssistantContext::cases()[0]));
        } catch (Throwable $e) {
            return $e;
        }
    }
}
