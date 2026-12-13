<?php

declare(strict_types=1);

namespace App\Integrations\Anthropic;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIException;
use Anthropic\Core\Exceptions\BadRequestException;
use Anthropic\Core\Exceptions\InternalServerException;
use Anthropic\Core\Exceptions\RateLimitException;
use Anthropic\Messages\CacheControlEphemeral;
use Anthropic\Messages\Message;
use Anthropic\Messages\MessageParam;
use Anthropic\Messages\MessageParam\Role;
use Anthropic\Messages\OutputConfig\Effort;
use Anthropic\Messages\StopReason;
use Anthropic\Messages\TextBlock;
use Anthropic\Messages\TextBlockParam;
use Anthropic\Messages\Tool;
use Anthropic\Messages\Tool\InputSchema;
use Anthropic\Messages\ToolChoiceAuto;
use Anthropic\Messages\ToolResultBlockParam;
use Anthropic\Messages\ToolUseBlock;
use Anthropic\Messages\ToolUseBlockParam;
use Anthropic\RequestOptions;
use App\AI\Availability;
use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Setting;
use App\AI\Model\Tokens;
use App\AI\Model\ToolCall;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\SystemPrompt;
use App\Enum\TurnRole;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use SensitiveParameter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpClient\HttpClient;
use Symfony\Component\HttpClient\Psr18Client;

final readonly class AnthropicAssistant implements AssistantInterface
{
    public const string SPEND_LIMIT_REACHED = 'Anthropic refused an assistant request: the workspace\'s monthly spend limit is reached.';

    public const string TIER_LIMIT_REACHED = 'Anthropic refused an assistant request: the organisation\'s monthly usage cap for its tier is reached.';

    private const string SPEND_LIMIT_ERROR = 'You have reached your specified workspace API usage limits';

    private const string TIER_LIMIT_CODE = 'enforced_spend_limit_reached';

    public function __construct(
        private Availability $availability,
        private SystemPrompt $systemPrompt,
        private LoggerInterface $logger,
        #[Autowire('%env(ASSISTANT_API_KEY)%')]
        #[SensitiveParameter]
        private string $apiKey,
        #[Autowire('%env(int:ASSISTANT_MAX_TOKENS)%')]
        private int $maxTokens = 16000,
    ) {
    }

    /** The same assistant calling with another key: the owner's test key, for an evaluation run (sc-3986). */
    public function withKey(#[SensitiveParameter] string $apiKey): self
    {
        return new self($this->availability, $this->systemPrompt, $this->logger, $apiKey, $this->maxTokens);
    }

    public function isEnabled(): bool
    {
        return $this->availability->isEnabled();
    }

    public function provider(): string
    {
        return 'anthropic';
    }

    public function chat(Ask $ask, Setting $setting): Answer
    {
        $prompt = $this->systemPrompt->build($ask);

        try {
            $response = new Client(apiKey: $this->apiKey)->messages->create(
                maxTokens: $this->maxTokens,
                messages: $this->conversation($ask),
                model: $setting->model,
                outputConfig: ['effort' => Effort::from($setting->effort->value)],
                system: $this->system($prompt),
                thinking: ['type' => 'adaptive'],
                toolChoice: [] === $ask->tools ? null : ToolChoiceAuto::with(disableParallelToolUse: true),
                tools: $this->tools($ask),
                requestOptions: self::oneAttempt($setting),
            );
        } catch (APIException $e) {
            throw $this->translated($e);
        }

        return $this->answer($response);
    }

    /** Per call, since the SDK lays each call's defaults (two retries) over the client's; its own timeout reaches no transport (sc-3987). */
    private static function oneAttempt(Setting $setting): RequestOptions
    {
        return RequestOptions::with(
            timeout: (float) $setting->timeoutSeconds,
            maxRetries: 0,
            transporter: new Psr18Client(HttpClient::create(['max_duration' => (float) $setting->timeoutSeconds])),
        );
    }

    private function translated(APIException $e): AssistantSwitchedOff|AssistantUnavailable|AssistantFailed
    {
        $spendLimit = $this->spendLimit($e);

        if (null !== $spendLimit) {
            $this->logger->critical($spendLimit);

            return new AssistantSwitchedOff('The assistant is not available.', 0, $e);
        }

        if ($e instanceof RateLimitException || $e instanceof InternalServerException || $e instanceof APIConnectionException) {
            $this->logger->warning('Assistant provider unavailable', ['exception' => $e]);

            $retryAfter = $e->response?->getHeaderLine('retry-after') ?? '';

            return new AssistantUnavailable('The assistant is busy. Please try again.', 0, $e, '' === $retryAfter ? null : $retryAfter);
        }

        return new AssistantFailed('The assistant provider rejected the request.', 0, $e);
    }

    private function spendLimit(APIException $e): ?string
    {
        if (!$e instanceof BadRequestException && !$e instanceof RateLimitException) {
            return null;
        }

        $error = Type\shape(['error' => Type\shape([
            'message' => Type\string(),
            'details' => Type\optional(Type\shape(['error_code' => Type\optional(Type\string())], allowUnknownFields: true)),
        ], allowUnknownFields: true)], allowUnknownFields: true);

        try {
            $refusal = Json\typed((string) $e->response?->getBody(), $error)['error'];
        } catch (Json\Exception\DecodeException) {
            return null;
        }

        return match (true) {
            self::TIER_LIMIT_CODE === ($refusal['details']['error_code'] ?? null) => self::TIER_LIMIT_REACHED,
            Str\starts_with($refusal['message'], self::SPEND_LIMIT_ERROR) => self::SPEND_LIMIT_REACHED,
            default => null,
        };
    }

    private function answer(Message $response): Answer
    {
        $tokens = new Tokens(
            input: $response->usage->inputTokens,
            output: $response->usage->outputTokens,
            cacheCreationInput: $response->usage->cacheCreationInputTokens ?? 0,
            cacheReadInput: $response->usage->cacheReadInputTokens ?? 0,
        );

        if (StopReason::REFUSAL->value === $response->stopReason) {
            throw new AssistantRefused('assistant.refused', tokens: $tokens);
        }

        $calls = Vec\filter_nulls(Vec\map(
            $response->content,
            static fn (mixed $block): ?ToolUseBlock => $block instanceof ToolUseBlock ? $block : null,
        ));

        if ([] !== $calls) {
            $call = $calls[0];
            $dropped = Vec\drop($calls, 1);

            if ([] !== $dropped) {
                $this->logger->warning('The assistant answered with more than one tool call; only the first is returned.', [
                    'returned' => ['name' => $call->name, 'id' => $call->id],
                    'dropped' => Vec\map($dropped, static fn (ToolUseBlock $block): array => ['name' => $block->name, 'id' => $block->id]),
                ]);
            }

            return Answer::call(new ToolCall(name: $call->name, args: $call->input, callId: $call->id), $tokens);
        }

        foreach ($response->content as $block) {
            if ($block instanceof TextBlock) {
                return Answer::text($block->text, $tokens);
            }
        }

        throw new AssistantFailed(\sprintf(
            'The assistant returned nothing usable (stop reason: %s).',
            $response->stopReason ?? 'unknown',
        ), tokens: $tokens);
    }

    /**
     * @param array{cacheable: list<string>, perRequest: list<string>} $prompt
     *
     * @return list<TextBlockParam>
     */
    private function system(array $prompt): array
    {
        $blocks = [];

        foreach ($prompt['cacheable'] as $i => $text) {
            $last = $i === \count($prompt['cacheable']) - 1;

            $blocks[] = TextBlockParam::with(
                text: $text,
                cacheControl: $last ? CacheControlEphemeral::with(CacheControlEphemeral\TTL::TTL_5M) : null,
            );
        }

        foreach ($prompt['perRequest'] as $text) {
            $blocks[] = TextBlockParam::with(text: $text);
        }

        return $blocks;
    }

    /** @return list<MessageParam> */
    private function conversation(Ask $ask): array
    {
        return Vec\map($ask->conversation, static fn (Turn $turn): MessageParam => match ($turn->role) {
            TurnRole::User => MessageParam::with(content: $turn->text ?? '', role: Role::USER),
            TurnRole::Assistant => MessageParam::with(content: $turn->text ?? '', role: Role::ASSISTANT),
            TurnRole::ToolCall => MessageParam::with(
                content: [ToolUseBlockParam::with(
                    id: $turn->callId ?? '',
                    input: $turn->args ?? [],
                    name: $turn->name ?? '',
                )],
                role: Role::ASSISTANT,
            ),

            TurnRole::ToolResult => MessageParam::with(
                content: [ToolResultBlockParam::with(
                    toolUseID: $turn->callId ?? '',
                    content: Json\encode($turn->result),
                )],
                role: Role::USER,
            ),
        });
    }

    /** @return list<Tool>|null */
    private function tools(Ask $ask): ?array
    {
        if ([] === $ask->tools) {
            return null;
        }

        return Vec\map($ask->tools, static fn (ToolDefinition $tool): Tool => Tool::with(
            inputSchema: InputSchema::with(
                properties: $tool->inputSchema['properties'] ?? null,
                required: $tool->inputSchema['required'] ?? null,
            ),
            name: $tool->name,
            description: $tool->description,
        ));
    }
}
