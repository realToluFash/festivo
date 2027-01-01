<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\AssistantContext;
use App\Enum\ToolAccess;
use LogicException;
use Psl\Str;
use ReflectionMethod;
use ReflectionObject;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/** Every tool on every service, found by its `#[AssistantTool]` (the kernel tags the service). */
final class ToolRegistry
{
    public const string TAG = 'app.assistant_tool';

    /** @var array<string, Tool>|null */
    private ?array $tools = null;

    /** @param iterable<object> $services */
    public function __construct(
        #[AutowireIterator(self::TAG)]
        private readonly iterable $services,
    ) {
    }

    /** @return array<string, Tool> by name */
    public function all(): array
    {
        return $this->tools ??= $this->discover();
    }

    public function named(string $name): ?Tool
    {
        return $this->all()[$name] ?? null;
    }

    /** @return array<string, Tool> */
    private function discover(): array
    {
        $tools = [];

        foreach ($this->services as $service) {
            foreach (new ReflectionObject($service)->getMethods(ReflectionMethod::IS_PUBLIC) as $method) {
                foreach ($method->getAttributes(AssistantTool::class) as $attribute) {
                    $tool = new Tool($attribute->newInstance(), $service, $method, self::contextsOf($method));

                    if (ToolAccess::Propose === $tool->declaration->access && [] === $tool->contexts) {
                        throw new LogicException(Str\format('The propose tool "%s" names no context.', $tool->name()));
                    }

                    if (isset($tools[$tool->name()])) {
                        throw new LogicException(Str\format('Two tools are called "%s".', $tool->name()));
                    }

                    $tools[$tool->name()] = $tool;
                }
            }
        }

        return $tools;
    }

    /** @return list<AssistantContext> the class's contexts, then the method's beside them */
    private static function contextsOf(ReflectionMethod $method): array
    {
        $contexts = [];

        foreach ([...$method->getDeclaringClass()->getAttributes(ToolContext::class), ...$method->getAttributes(ToolContext::class)] as $attribute) {
            $contexts = [...$contexts, ...$attribute->newInstance()->contexts];
        }

        return $contexts;
    }
}
