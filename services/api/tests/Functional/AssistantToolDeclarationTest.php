<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Resource\ResourceRegistry;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolRegistry;
use App\Enum\AssistantContext;
use App\Enum\ToolAccess;
use App\Locale\SupportedLocales;
use App\Tests\Double\Assistant\DirectoryReachingTool;
use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use ReflectionClass;
use ReflectionNamedType;
use SplFileInfo;
use Symfony\Component\Translation\TranslatorBagInterface;
use Throwable;

/** Every assistant tool and resource is found, tools declare read or propose, and both load ids only through the person's reach (sc-79, sc-78, sc-3985). */
final class AssistantToolDeclarationTest extends FunctionalTestCase
{
    /** What may load a row by its id alone; a tool reaches none of it except through `ToolReach`. */
    private const array LOADERS = ['App\\Repository\\', 'App\\Http\\Access\\Interfaces\\', 'App\\AI\\Interfaces\\ReachedEventLoaderInterface', 'Doctrine\\'];

    #[Test]
    public function everyToolInTheSourceIsFoundByTheRegistry(): void
    {
        $declared = [];

        foreach (self::toolFiles() as $source) {
            foreach (Regex\every_match($source, '/#\[AssistantTool\(\s*name:\s*\'([a-z_]+)\'/') ?? [] as $match) {
                $declared[] = $match[1];
            }
        }

        $found = Vec\keys(self::service(ToolRegistry::class)->all());

        self::assertNotEmpty($declared);
        self::assertSame([], Vec\values(Dict\diff($declared, $found)), 'a tool the registry does not find: is its class a service?');
    }

    #[Test]
    public function everyResourceInTheSourceIsFoundByTheRegistry(): void
    {
        $declared = [];

        foreach (self::toolFiles() as $source) {
            foreach (Regex\every_match($source, '/#\[AssistantResource\(\s*uriTemplate:\s*\'([^\']+)\'/') ?? [] as $match) {
                $declared[] = $match[1];
            }
        }

        $found = Vec\keys(self::service(ResourceRegistry::class)->all());

        self::assertContains('soirely://events/{eventId}', $declared);
        self::assertSame([], Vec\values(Dict\diff($declared, $found)), 'a resource the registry does not find: is its class a service?');
    }

    #[Test]
    public function everyTemplateAContextAcceptsHasAResolver(): void
    {
        $found = self::service(ResourceRegistry::class)->all();
        $unresolved = [];

        foreach (AssistantContext::cases() as $context) {
            foreach ($context->resourceTemplates() as $template) {
                if (!Iter\contains_key($found, $template)) {
                    $unresolved[] = $context->value . ': ' . $template;
                }
            }
        }

        self::assertSame([], $unresolved, 'a template a context accepts that no resource declares');
    }

    #[Test]
    public function everyToolDeclaresReadOrPropose(): void
    {
        $undeclared = [];

        foreach (self::toolClasses() as $path => $class) {
            foreach (new ReflectionClass($class)->getMethods() as $method) {
                foreach ($method->getAttributes(AssistantTool::class) as $attribute) {
                    try {
                        $attribute->newInstance();
                    } catch (Throwable) {
                        $undeclared[] = $path . '::' . $method->getName();
                    }
                }
            }
        }

        self::assertSame([], $undeclared, 'a tool that names no access: read or propose');
    }

    /** Every resource, those later stories add included, names the permission its data's own route needs and the Looked at label the person reads, in every locale (sc-3984). */
    #[Test]
    public function everyResourceDeclaresAPermissionAndALookedAtLabelInEveryLocale(): void
    {
        $translator = self::serviceById('translator', TranslatorBagInterface::class);
        $unlabelled = [];

        foreach (self::service(ResourceRegistry::class)->all() as $template => $resolver) {
            foreach (SupportedLocales::ALL as $locale) {
                $catalogue = $translator->getCatalogue($locale);

                if ('' === $resolver->declaration->lookedAt || !$catalogue->defines($resolver->declaration->lookedAt, 'messages+intl-icu')) {
                    $unlabelled[] = $template . ' (' . $locale . ')';
                }
            }
        }

        self::assertSame([], $unlabelled, 'a resource whose Looked at label is missing from a catalogue');
    }

    /** A propose tool's parts are checked against the shape it declares, so it must declare one; a read tool proposes nothing (sc-3985). */
    #[Test]
    public function aProposeToolDeclaresItsPartsShapeAndOnlyAProposeToolDoes(): void
    {
        foreach (self::service(ToolRegistry::class)->all() as $name => $tool) {
            self::assertSame(ToolAccess::Propose === $tool->declaration->access, [] !== $tool->declaration->proposes, $name);
        }
    }

    #[Test]
    public function everyToolHasATypedInput(): void
    {
        foreach (self::service(ToolRegistry::class)->all() as $name => $tool) {
            self::assertSame('object', $tool->inputSchema()['type'], $name);
        }
    }

    #[Test]
    public function noToolsServiceReachesALoaderOtherThanToolReach(): void
    {
        $offenders = Vec\keys(Dict\filter(self::toolClasses(), self::reachesPastToolReach(...)));

        self::assertSame([], $offenders, 'load an id through ToolReach, behind the person\'s grants, never by the id alone');
    }

    #[Test]
    public function aToolThatTakesTheAccessLayersDirectoryIsCaught(): void
    {
        self::assertTrue(self::reachesPastToolReach(DirectoryReachingTool::class));
    }

    /** @param class-string $name */
    private static function reachesPastToolReach(string $name): bool
    {
        $class = new ReflectionClass($name);
        $source = File\read(Type\non_empty_string()->coerce($class->getFileName()));

        if (null !== Regex\first_match($source, '/->find(All|By|OneBy)?\(/')) {
            return true;
        }

        foreach ($class->getConstructor()?->getParameters() ?? [] as $parameter) {
            $type = $parameter->getType();
            $typeName = $type instanceof ReflectionNamedType ? $type->getName() : (string) $type;

            foreach (self::LOADERS as $loader) {
                if (Str\contains($typeName, $loader)) {
                    return true;
                }
            }
        }

        return false;
    }

    /** @return array<string, class-string> by path */
    private static function toolClasses(): array
    {
        return Dict\map(self::toolFiles(), static function (string $source): string {
            $namespace = Regex\first_match($source, '/^namespace ([^;]+);/m')[1] ?? '';
            $class = $namespace . '\\' . (Regex\first_match($source, '/^(?:final )?(?:readonly )?class (\w+)/m')[1] ?? '');

            return \class_exists($class) ? $class : self::fail('no class in a file that declares a tool: ' . $class);
        });
    }

    /** @return array<string, string> source by path, for every file under src/ that declares a tool or a resource */
    private static function toolFiles(): array
    {
        $root = \dirname(__DIR__, 2);
        $files = [];

        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/src')) as $file) {
            if (!$file instanceof SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }

            $source = File\read(Type\non_empty_string()->coerce($file->getPathname()));

            if (Str\contains($source, '#[AssistantTool(') || Str\contains($source, '#[AssistantResource(')) {
                $files[Str\after($file->getPathname(), $root) ?? $file->getPathname()] = $source;
            }
        }

        return $files;
    }
}
