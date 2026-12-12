<?php

declare(strict_types=1);

namespace App\AI\Resource;

use LogicException;
use Psl\Str;
use ReflectionMethod;
use ReflectionObject;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/** Every resource on every service, found by its `#[AssistantResource]` (the kernel tags the service). */
final class ResourceRegistry
{
    public const string TAG = 'app.assistant_resource';

    /** @var array<string, Resolver>|null */
    private ?array $resources = null;

    /** @param iterable<object> $services */
    public function __construct(
        #[AutowireIterator(self::TAG)]
        private readonly iterable $services,
    ) {
    }

    /** @return array<string, Resolver> by URI template */
    public function all(): array
    {
        return $this->resources ??= $this->discover();
    }

    /** @return array<string, Resolver> */
    private function discover(): array
    {
        $resources = [];

        foreach ($this->services as $service) {
            foreach (new ReflectionObject($service)->getMethods(ReflectionMethod::IS_PUBLIC) as $method) {
                foreach ($method->getAttributes(AssistantResource::class) as $attribute) {
                    $resolver = new Resolver($attribute->newInstance(), $service, $method);

                    if (isset($resources[$resolver->template()])) {
                        throw new LogicException(Str\format('Two resources read "%s".', $resolver->template()));
                    }

                    $resources[$resolver->template()] = $resolver;
                }
            }
        }

        return $resources;
    }
}
