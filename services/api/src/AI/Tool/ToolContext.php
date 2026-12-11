<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\AssistantContext;
use Attribute;
use Psl\Vec;

/** The contexts a tool is offered in. On a class it covers every tool there, and a method's add to its class's. A read tool naming none is in every context; a propose tool must name one (sc-77). */
#[Attribute(Attribute::TARGET_CLASS | Attribute::TARGET_METHOD | Attribute::IS_REPEATABLE)]
final readonly class ToolContext
{
    /** @var list<AssistantContext> */
    public array $contexts;

    public function __construct(AssistantContext ...$contexts)
    {
        $this->contexts = Vec\values($contexts);
    }
}
