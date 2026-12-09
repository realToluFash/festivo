<?php

declare(strict_types=1);

namespace App;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceRegistry;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolRegistry;
use ReflectionMethod;
use Symfony\Bundle\FrameworkBundle\Kernel\MicroKernelTrait;
use Symfony\Component\DependencyInjection\ChildDefinition;
use Symfony\Component\DependencyInjection\Compiler\CompilerPassInterface;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\HttpKernel\Kernel as BaseKernel;
use Symfony\Component\Routing\Matcher\CompiledUrlMatcher;

class Kernel extends BaseKernel implements CompilerPassInterface
{
    use MicroKernelTrait;

    protected function build(ContainerBuilder $container): void
    {
        // @mago-expect analysis:invalid-argument Symfony reads the third parameter's type to find the attribute on methods; its signature says only Reflector
        $container->registerAttributeForAutoconfiguration(AssistantTool::class, static function (ChildDefinition $definition, AssistantTool $tool, ReflectionMethod $method): void {
            if (!$definition->hasTag(ToolRegistry::TAG)) {
                $definition->addTag(ToolRegistry::TAG);
            }
        });
        // @mago-expect analysis:invalid-argument Symfony reads the third parameter's type to find the attribute on methods; its signature says only Reflector
        $container->registerAttributeForAutoconfiguration(AssistantResource::class, static function (ChildDefinition $definition, AssistantResource $resource, ReflectionMethod $method): void {
            if (!$definition->hasTag(ResourceRegistry::TAG)) {
                $definition->addTag(ResourceRegistry::TAG);
            }
        });
    }

    /** An API resource has one URL: a path with a trailing slash is a 404, not a redirect to the slash-less route. */
    public function process(ContainerBuilder $container): void
    {
        $router = $container->getDefinition('router.default');
        $router->replaceArgument(2, ['matcher_class' => CompiledUrlMatcher::class] + $router->getArgument(2));
    }
}
