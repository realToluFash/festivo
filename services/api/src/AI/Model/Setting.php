<?php

declare(strict_types=1);

namespace App\AI\Model;

use App\Enum\AssistantContext;
use App\Enum\Effort;

final readonly class Setting
{
    /** @param positive-int $timeoutSeconds */
    public function __construct(
        public string $model,
        public Effort $effort,
        public int $timeoutSeconds,
    ) {
    }

    public static function primary(AssistantContext $context): self
    {
        $models = $context->models();

        return new self($models['primary'][0], $models['primary'][1], $models['timeoutSeconds']);
    }

    public static function fallback(AssistantContext $context): self
    {
        $models = $context->models();

        return new self($models['fallback'][0], $models['fallback'][1], $models['timeoutSeconds']);
    }
}
