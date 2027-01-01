<?php

declare(strict_types=1);

namespace App\AI\Model;

/** What the provider counted for one request; `input` is only the part of the prompt that was not cached, as Anthropic bills it (sc-80924), and `thinking` is the part of `output` spent on reasoning (sc-3996). */
final readonly class Tokens
{
    public function __construct(
        public int $input = 0,
        public int $output = 0,
        public int $cacheCreationInput = 0,
        public int $cacheReadInput = 0,
        public int $thinking = 0,
    ) {
    }
}
