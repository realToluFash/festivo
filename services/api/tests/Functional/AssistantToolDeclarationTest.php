<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolRegistry;
use App\Tests\FunctionalTestCase;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\File;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/** Every assistant tool is found, declares read or write, and loads ids only through the person's reach (sc-79). */
final class AssistantToolDeclarationTest extends FunctionalTestCase
{
    #[Test]
    public function everyToolInTheSourceIsFoundByTheRegistry(): void
    {
        $declared = [];

        foreach (self::toolFiles() as $path => $source) {
            foreach (Regex\every_match($source, '/#\[AssistantTool\(\s*name:\s*\'([a-z_]+)\'/') ?? [] as $match) {
                $declared[] = $match[1];
            }
        }

        $found = Vec\keys(self::service(ToolRegistry::class)->all());

        self::assertNotEmpty($declared);
        self::assertSame([], Vec\values(Dict\diff($declared, $found)), 'a tool the registry does not find: is its class a service?');
    }

    /** The attribute will not construct without one, so a tool that skipped it fails here rather than shipping. */
    #[Test]
    public function everyToolDeclaresReadOrWriteAndATypedInput(): void
    {
        foreach (self::service(ToolRegistry::class)->all() as $name => $tool) {
            self::assertInstanceOf(AssistantTool::class, $tool->declaration, $name);
            self::assertSame('object', $tool->inputSchema()['type'], $name);
        }
    }

    #[Test]
    public function noToolsServiceReachesARepositorysPlainFind(): void
    {
        $offenders = [];

        foreach (self::toolFiles() as $path => $source) {
            if (Str\contains($source, 'App\\Repository\\') || null !== Regex\first_match($source, '/->find(All|By|OneBy)?\(/')) {
                $offenders[] = $path;
            }
        }

        self::assertSame([], $offenders, 'load an id through ToolReach, behind the person\'s grants, never by the id alone');
    }

    /** @return array<string, string> source by path, for every file under src/ that declares a tool */
    private static function toolFiles(): array
    {
        $root = \dirname(__DIR__, 2);
        $files = [];

        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root . '/src')) as $file) {
            if (!$file instanceof SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }

            $source = File\read(Type\non_empty_string()->coerce($file->getPathname()));

            if (Str\contains($source, '#[AssistantTool(')) {
                $files[Str\after($file->getPathname(), $root) ?? $file->getPathname()] = $source;
            }
        }

        return $files;
    }
}
