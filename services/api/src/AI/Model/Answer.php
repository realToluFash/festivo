<?php

declare(strict_types=1);

namespace App\AI\Model;

final readonly class Answer
{
    private function __construct(
        public ?string $text,
        public ?ToolCall $toolCall,
        public Tokens $tokens,
    ) {
    }

    public static function text(string $text, Tokens $tokens = new Tokens()): self
    {
        return new self($text, null, $tokens);
    }

    public static function call(ToolCall $call, Tokens $tokens = new Tokens()): self
    {
        return new self(null, $call, $tokens);
    }

    public function isToolCall(): bool
    {
        return null !== $this->toolCall;
    }
}
