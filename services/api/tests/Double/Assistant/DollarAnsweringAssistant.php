<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Answer;
use App\AI\Model\Ask;
use App\AI\Model\Tokens;

/** Answers every ask with two million output tokens, USD 1.00 at Haiku's prices, and counts the asks sent. */
final class DollarAnsweringAssistant implements AssistantInterface
{
    public int $sent = 0;

    public function __construct(
        private readonly string $model,
    ) {
    }

    public function isEnabled(): bool
    {
        return true;
    }

    public function provider(): string
    {
        return 'stub';
    }

    public function model(): string
    {
        return $this->model;
    }

    public function chat(Ask $ask): Answer
    {
        ++$this->sent;

        return Answer::text('In Lagos.', new Tokens(0, 2_000_000));
    }
}
