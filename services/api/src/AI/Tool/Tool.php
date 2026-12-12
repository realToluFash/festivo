<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use ReflectionMethod;
use ReflectionNamedType;
use ReflectionParameter;
use Symfony\Component\Uid\Uuid;

/** One method carrying `#[AssistantTool]`, on the service that holds it. */
final readonly class Tool
{
    /** @param list<AssistantContext> $contexts its own and its class's; none is every context */
    public function __construct(
        public AssistantTool $declaration,
        private object $service,
        private ReflectionMethod $method,
        public array $contexts = [],
    ) {
    }

    public function isIn(AssistantContext $context): bool
    {
        return [] === $this->contexts || Iter\contains($this->contexts, $context);
    }

    /** @return class-string the class that declares it */
    public function declaredOn(): string
    {
        return $this->method->getDeclaringClass()->getName();
    }

    public function name(): string
    {
        return $this->declaration->name;
    }

    /** @return array{type: 'object', properties: array<string, array<string, mixed>>, required: list<string>} */
    public function inputSchema(): array
    {
        $arguments = $this->arguments();

        return [
            'type' => 'object',
            'properties' => Dict\from_entries(Vec\map($arguments, fn (ReflectionParameter $parameter): array => [$parameter->getName(), $this->schemaOf($parameter)])),
            'required' => Vec\map(Vec\filter($arguments, static fn (ReflectionParameter $parameter): bool => !$parameter->isDefaultValueAvailable()), static fn (ReflectionParameter $parameter): string => $parameter->getName()),
        ];
    }

    /**
     * @param ToolScope            $scope running this tool's permission
     * @param array<string, mixed> $args
     *
     * @return mixed what the method returned: a read tool's answer, a propose tool's `Proposal`
     */
    public function call(ToolScope $scope, array $args): mixed
    {
        $values = Vec\map($this->method->getParameters(), fn (ReflectionParameter $parameter): mixed => ToolScope::class === self::typeOf($parameter)
            ? $scope
            : $this->argument($parameter, $args));

        return $this->method->invokeArgs($this->service, $values);
    }

    /** @return list<ReflectionParameter> the parameters the model fills, the scope left out */
    private function arguments(): array
    {
        return Vec\filter($this->method->getParameters(), static fn (ReflectionParameter $parameter): bool => ToolScope::class !== self::typeOf($parameter));
    }

    /** @param array<string, mixed> $args */
    private function argument(ReflectionParameter $parameter, array $args): mixed
    {
        $name = $parameter->getName();

        if (!Iter\contains_key($args, $name)) {
            return $parameter->isDefaultValueAvailable() ? $parameter->getDefaultValue() : throw self::invalid($name);
        }

        $value = $args[$name];

        return match (self::typeOf($parameter)) {
            Uuid::class => \is_string($value) && Uuid::isValid($value) ? Uuid::fromString($value) : throw self::invalid($name),
            'string' => \is_string($value) ? $value : throw self::invalid($name),
            'int' => \is_int($value) ? $value : throw self::invalid($name),
            'bool' => \is_bool($value) ? $value : throw self::invalid($name),
            'array' => \is_array($value) && \array_is_list($value) && [] !== self::itemsOf($parameter) ? $value : throw self::invalid($name),
            default => throw $this->unsupported($parameter),
        };
    }

    /** @return array<string, mixed> */
    private function schemaOf(ReflectionParameter $parameter): array
    {
        $schema = match (self::typeOf($parameter)) {
            Uuid::class => ['type' => 'string', 'format' => 'uuid'],
            'string' => ['type' => 'string'],
            'int' => ['type' => 'integer'],
            'bool' => ['type' => 'boolean'],
            'array' => [] === self::itemsOf($parameter) ? throw $this->unsupported($parameter) : ['type' => 'array', 'items' => self::itemsOf($parameter)],
            default => throw $this->unsupported($parameter),
        };

        $described = $parameter->getAttributes(ToolArgument::class)[0] ?? null;

        return null === $described ? $schema : [...$schema, 'description' => $described->newInstance()->description];
    }

    /** @return array<string, mixed> an `array` parameter's items, as its `ToolArgument` declares them */
    private static function itemsOf(ReflectionParameter $parameter): array
    {
        return ($parameter->getAttributes(ToolArgument::class)[0] ?? null)?->newInstance()->schema ?? [];
    }

    private static function typeOf(ReflectionParameter $parameter): string
    {
        $type = $parameter->getType();

        return $type instanceof ReflectionNamedType ? $type->getName() : '';
    }

    private static function invalid(string $argument): ApiException
    {
        return new ApiException(ErrorCode::BadRequest, ShapeRefusal::REQUEST, [[
            'propertyPath' => 'args.' . $argument,
            'message' => ShapeRefusal::FIELD,
            'code' => 'invalid_shape',
        ]]);
    }

    private function unsupported(ReflectionParameter $parameter): LogicException
    {
        return new LogicException(Str\format('Tool "%s" takes $%s, of a type a model cannot send.', $this->name(), $parameter->getName()));
    }
}
