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

    /** @param array<string, Uuid> $ids as `match` found them */
    public function canonical(array $ids): string
    {
        [$origin, $path] = self::split($this->template());
        $id = fn (array $name): string => ($ids[$name[1]] ?? throw new LogicException(Str\format('Resource "%s" was not given $%s.', $this->template(), $name[1])))->toRfc4122();

        return Str\lowercase($origin) . Regex\replace_with($path, '/\{([a-zA-Z]+)\}/', $id);
    }

    /** @param array<string, Uuid> $ids as `match` found them */
    public function read(ToolScope $scope, Reading $reading, array $ids): ResourceContent
    {
        $scope = $scope->running($this->declaration->permission);
        $values = Vec\map($this->method->getParameters(), fn (ReflectionParameter $parameter): mixed => match (self::typeOf($parameter)) {
            ToolScope::class => $scope,
            Reading::class => $reading,
            default => $ids[$parameter->getName()] ?? throw new LogicException(Str\format('Resource "%s" takes $%s, which its template does not name.', $this->template(), $parameter->getName())),
        });
        $read = $this->method->invokeArgs($this->service, $values);

        return $read instanceof ResourceContent ? $read : new ResourceContent(Type\dict(Type\string(), Type\mixed())->coerce($read));
    }

    private static function typeOf(ReflectionParameter $parameter): string
    {
        $type = $parameter->getType();

        return $type instanceof ReflectionNamedType ? $type->getName() : '';
    }

    /** @return non-empty-string RFC 6570 level 1: each `{name}` takes one path segment; the scheme and host match in any case (RFC 3986 §6.2.2.1), the rest exactly */
    private static function patternOf(string $template): string
    {
        [$origin, $path] = self::split($template);
        $pattern = '(?i:' . \preg_quote($origin, '~') . ')';

        foreach (Regex\every_match($path, '/\{([a-zA-Z]+)\}|[^{]+/') ?? [] as $part) {
            $pattern .= isset($part[1]) ? '(?<' . $part[1] . '>[^/?#]+)' : \preg_quote($part[0], '~');
        }

        return '~^' . $pattern . '$~';
    }

    /** @return array{string, string} the scheme and host, then the rest */
    private static function split(string $template): array
    {
        $origin = Regex\first_match($template, '~^[a-zA-Z][a-zA-Z0-9+.-]*://[^/?#{]*~')[0] ?? '';

        return [$origin, Str\slice($template, Str\length($origin))];
    }
}
