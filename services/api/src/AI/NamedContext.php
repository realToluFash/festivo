<?php

declare(strict_types=1);

namespace App\AI;

use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Psl\Str;
use Psl\Vec;

/** The context a chat or a tools list names, refused alike in both when no context has that name. */
final class NamedContext
{
    public static function from(string $named): AssistantContext
    {
        return AssistantContext::tryFrom($named) ?? throw new ApiException(ErrorCode::BadRequest, 'assistant.context_unknown', parameters: [
            '{context}' => $named,
            '{known}' => Str\join(Vec\map(AssistantContext::cases(), static fn (AssistantContext $c): string => $c->value), ', '),
        ]);
    }
}
