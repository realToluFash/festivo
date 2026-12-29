<?php

declare(strict_types=1);

namespace App\Integrations\Anthropic;

use Anthropic\Client;
use Anthropic\Core\Exceptions\APIConnectionException;
use Anthropic\Core\Exceptions\APIException;
use Anthropic\Core\Exceptions\BadRequestException;
use Anthropic\Core\Exceptions\InternalServerException;
use Anthropic\Core\Exceptions\RateLimitException;
use Anthropic\Messages\Base64ImageSource;
use Anthropic\Messages\Base64PDFSource;
use Anthropic\Messages\CacheControlEphemeral;
use Anthropic\Messages\DocumentBlockParam;
use Anthropic\Messages\ImageBlockParam;
use Anthropic\Messages\InputJSONDelta;
use Anthropic\Messages\MessageDeltaUsage;
use Anthropic\Messages\MessageParam;
use Anthropic\Messages\MessageParam\Role;
use Anthropic\Messages\OutputConfig\Effort;
use Anthropic\Messages\RawContentBlockDeltaEvent;
use Anthropic\Messages\RawContentBlockStartEvent;
use Anthropic\Messages\RawMessageDeltaEvent;
use Anthropic\Messages\RawMessageStartEvent;
use Anthropic\Messages\StopReason;
use Anthropic\Messages\TextBlock;
use Anthropic\Messages\TextBlockParam;
use Anthropic\Messages\TextDelta;
use Anthropic\Messages\Tool;
use Anthropic\Messages\Tool\InputSchema;
use Anthropic\Messages\ToolChoiceAuto;
use Anthropic\Messages\ToolResultBlockParam;
use Anthropic\Messages\ToolUseBlock;
use Anthropic\Messages\ToolUseBlockParam;
use Anthropic\Messages\Usage;
use Anthropic\RequestOptions;
use App\AI\Availability;
use App\AI\Exception\AssistantFailed;
use App\AI\Exception\AssistantRefused;
use App\AI\Exception\AssistantSwitchedOff;
use App\AI\Exception\AssistantUnavailable;
use App\AI\Exception\TurnStopped;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Interfaces\FragmentWriterInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Attachment;
use App\AI\Model\Setting;
use App\AI\Model\Tokens;
use App\AI\Model\ToolCall;
use App\AI\Model\ToolDefinition;
use App\AI\Model\Turn;
use App\AI\SystemPrompt;
use App\Enum\TurnRole;
use Psl\Encoding\Base64;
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

    public function chat(Ask $ask, Setting $setting, ?FragmentWriterInterface $writer = null): Answer
    {
        if (null !== $writer) {
            return $this->streamed($ask, $setting, $writer);
        }

        try {
            $response = new Client(apiKey: $this->apiKey)->messages->create(
                maxTokens: $this->maxTokens,
                messages: $this->conversation($ask),
                model: $setting->model,
                outputConfig: ['effort' => Effort::from($setting->effort->value)],
                system: $this->system($this->systemPrompt->build($ask)),
                thinking: ['type' => 'adaptive'],
                toolChoice: [] === $ask->tools ? null : ToolChoiceAuto::with(disableParallelToolUse: true),
                tools: $this->tools($ask),
                requestOptions: self::oneAttempt($setting),
            );
        } catch (APIException $e) {
            throw $this->translated($e);
        }

        $tokens = self::tokensOf($response->usage);
        $texts = Vec\filter_nulls(Vec\map($response->content, static fn (mixed $block): ?string => $block instanceof TextBlock ? $block->text : null));
        $calls = Vec\filter_nulls(Vec\map(
            $response->content,
            static fn (mixed $block): ?ToolCall => $block instanceof ToolUseBlock ? new ToolCall(name: $block->name, args: $block->input, callId: $block->id) : null,
        ));

        return $this->answer($response->stopReason, $texts, $calls, $tokens);
    }

    /** Text goes to the writer as it arrives; a tool call is kept until its input is whole. On a Stop the stream is left to its destructor, which cancels the transfer: closing it part way through its generator crashes PHP (sc-3988). */
    private function streamed(Ask $ask, Setting $setting, FragmentWriterInterface $writer): Answer
    {
        $tokens = new Tokens();
        $stopReason = null;
        /** @var array<int, string> $texts */
        $texts = [];
        /** @var array<int, array{id: string, name: string, input: string}> $calls */
        $calls = [];

        try {
            $stream = new Client(apiKey: $this->apiKey)->messages->createStream(
                maxTokens: $this->maxTokens,
                messages: $this->conversation($ask),
                model: $setting->model,
                outputConfig: ['effort' => Effort::from($setting->effort->value)],
                system: $this->system($this->systemPrompt->build($ask)),
                thinking: ['type' => 'adaptive'],
                toolChoice: [] === $ask->tools ? null : ToolChoiceAuto::with(disableParallelToolUse: true),
                tools: $this->tools($ask),
                requestOptions: self::oneAttempt($setting),
            );

            try {
                foreach ($stream as $event) {
                    if ($event instanceof RawMessageStartEvent) {
                        $tokens = self::tokensOf($event->message->usage);
                    } elseif ($event instanceof RawContentBlockStartEvent && $event->contentBlock instanceof ToolUseBlock) {
                        $calls[$event->index] = ['id' => $event->contentBlock->id, 'name' => $event->contentBlock->name, 'input' => ''];
                    } elseif ($event instanceof RawContentBlockDeltaEvent && $event->delta instanceof TextDelta) {
                        $texts[$event->index] = ($texts[$event->index] ?? '') . $event->delta->text;
                        $writer->write($event->delta->text);

                        continue;
                    } elseif ($event instanceof RawContentBlockDeltaEvent && $event->delta instanceof InputJSONDelta && isset($calls[$event->index])) {
                        $calls[$event->index]['input'] .= $event->delta->partialJSON;
                    } elseif ($event instanceof RawMessageDeltaEvent) {
                        $stopReason = $event->delta->stopReason;
                        $tokens = new Tokens(
                            input: $event->usage->inputTokens ?? $tokens->input,
                            output: $event->usage->outputTokens,
                            cacheCreationInput: $event->usage->cacheCreationInputTokens ?? $tokens->cacheCreationInput,
                            cacheReadInput: $event->usage->cacheReadInputTokens ?? $tokens->cacheReadInput,
                            thinking: self::thinkingOf($event->usage),
                        );
                    }

                    $writer->pulse();
                }
            } catch (TurnStopped $e) {
                throw $e->withTokens($tokens);
            }
        } catch (APIException $e) {
            throw $this->translated($e);
        }

        return $this->answer($stopReason, Vec\values($texts), Vec\map(
            Vec\values($calls),
            static fn (array $call): ToolCall => self::wholeCall($call, $tokens),
        ), $tokens);
    }

    /** @param array{id: string, name: string, input: string} $call */
    private static function wholeCall(array $call, Tokens $tokens): ToolCall
    {
        try {
            $args = Type\dict(Type\string(), Type\mixed())->coerce('' === $call['input'] ? [] : Json\decode($call['input']));
        } catch (Json\Exception\DecodeException|Type\Exception\CoercionException $e) {
            throw new AssistantFailed(Str\format('The assistant\'s call to %s ended before its input was whole.', $call['name']), 0, $e, $tokens);
        }

        return new ToolCall(name: $call['name'], args: $args, callId: $call['id']);
    }

    private static function tokensOf(Usage $usage): Tokens
    {
        return new Tokens(
            input: $usage->inputTokens,
            output: $usage->outputTokens,
            cacheCreationInput: $usage->cacheCreationInputTokens ?? 0,
            cacheReadInput: $usage->cacheReadInputTokens ?? 0,
            thinking: self::thinkingOf($usage),
        );
    }

    /** This version of the SDK has no property for the breakdown, and keeps it as it came. */
    private static function thinkingOf(MessageDeltaUsage|Usage $usage): int
    {
        $counted = Json\typed(Json\encode($usage), Type\shape([
            'output_tokens_details' => Type\optional(Type\nullable(Type\shape(['thinking_tokens' => Type\int()], allowUnknownFields: true))),
        ], allowUnknownFields: true));

        return $counted['output_tokens_details']['thinking_tokens'] ?? 0;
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

    /**
     * @param list<string>   $texts
     * @param list<ToolCall> $calls
     */
    private function answer(?string $stopReason, array $texts, array $calls, Tokens $tokens): Answer
    {
        if (StopReason::REFUSAL->value === $stopReason) {
            throw new AssistantRefused('assistant.refused', tokens: $tokens);
        }

        if ([] !== $calls) {
            $call = $calls[0];
            $dropped = Vec\drop($calls, 1);

            if ([] !== $dropped) {
                $this->logger->warning('The assistant answered with more than one tool call; only the first is returned.', [
                    'returned' => ['name' => $call->name, 'id' => $call->callId],
                    'dropped' => Vec\map($dropped, static fn (ToolCall $dropped): array => ['name' => $dropped->name, 'id' => $dropped->callId]),
                ]);
            }

            return Answer::call($call, $tokens);
        }

        if ([] !== $texts) {
            return Answer::text($texts[0], $tokens);
        }

        throw new AssistantFailed(Str\format(
            'The assistant returned nothing usable (stop reason: %s).',
            $stopReason ?? 'unknown',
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
            TurnRole::User => MessageParam::with(content: self::said($turn), role: Role::USER),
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

    /** @return string|list<DocumentBlockParam|ImageBlockParam|TextBlockParam> the file before the words, as the provider reads it best */
    private static function said(Turn $turn): string|array
    {
        $attachment = $turn->attachment;

        if (null === $attachment) {
            return $turn->text ?? '';
        }

        $data = Base64\encode($attachment->bytes);

        return [
            Attachment::PDF === $attachment->mediaType
                ? DocumentBlockParam::with(source: Base64PDFSource::with(data: $data))
                : ImageBlockParam::with(source: Base64ImageSource::with(data: $data, mediaType: $attachment->mediaType)),
            TextBlockParam::with(text: $turn->text ?? ''),
        ];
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
