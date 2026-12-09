<?php

declare(strict_types=1);

namespace App\AI\Resource;

use App\AI\Tool\ToolScope;
use LogicException;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use ReflectionMethod;
use ReflectionNamedType;
use ReflectionParameter;
use Symfony\Component\Uid\Uuid;

/** One method carrying `#[AssistantResource]`, on the service that holds it. */
final readonly class Resolver
{
    /** @var non-empty-string */
    private string $pattern;

    public function __construct(
        public AssistantResource $declaration,
        private object $service,
        private ReflectionMethod $method,
    ) {
        $this->pattern = self::patternOf($declaration->uriTemplate);
    }

    public function template(): string
    {
        return $this->declaration->uriTemplate;
    }

    /** @return array<string, Uuid>|null the ids the URI names, or null when it does not fit the template or an id is not a UUID */
    public function match(string $uri): ?array
    {
        $match = Regex\first_match($uri, $this->pattern);

        if (null === $match) {
            return null;
        }

        $ids = [];

        foreach ($match as $name => $id) {
            if (!\is_string($name)) {
                continue;
            }

            if (!Uuid::isValid($id)) {
                return null;
            }

            $ids[$name] = Uuid::fromString($id);
        }

        return $ids;
    }

    /**
     * @param array<string, Uuid> $ids as `match` found them
     *
     * @return array<string, mixed>
     */
    public function read(ToolScope $scope, array $ids): array
    {
        $scope = $scope->running($this->declaration->permission);
        $values = Vec\map($this->method->getParameters(), fn (ReflectionParameter $parameter): mixed => self::isScope($parameter)
            ? $scope
            : $ids[$parameter->getName()] ?? throw new LogicException(Str\format('Resource "%s" takes $%s, which its template does not name.', $this->template(), $parameter->getName())));

        return Type\dict(Type\string(), Type\mixed())->coerce($this->method->invokeArgs($this->service, $values));
    }

    private static function isScope(ReflectionParameter $parameter): bool
    {
        $type = $parameter->getType();

        return $type instanceof ReflectionNamedType && ToolScope::class === $type->getName();
    }

    /** @return non-empty-string RFC 6570 level 1: each `{name}` takes one path segment; everything else is literal */
    private static function patternOf(string $template): string
    {
        $pattern = '';

        foreach (Regex\every_match($template, '/\{([a-zA-Z]+)\}|[^{]+/') ?? [] as $part) {
            $pattern .= isset($part[1]) ? '(?<' . $part[1] . '>[^/?#]+)' : \preg_quote($part[0], '~');
        }

        return '~^' . $pattern . '$~';
    }
}
