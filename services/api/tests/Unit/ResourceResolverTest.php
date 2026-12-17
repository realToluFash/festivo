<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\Resolver;
use App\Enum\Permission;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Str;
use ReflectionMethod;
use Symfony\Component\Uid\Uuid;

/** Only a template's scheme and host match in any case; a literal after them matches as written (sc-140539). */
final class ResourceResolverTest extends TestCase
{
    #[Test]
    public function aPathLiteralMatchesOnlyAsTheTemplateWritesIt(): void
    {
        $resolver = self::resolverOf('soirely://test-things/{thingId}/notes');
        $id = Uuid::v7();

        self::assertEquals(['thingId' => $id], $resolver->match('soirely://test-things/' . $id->toRfc4122() . '/notes'));
        self::assertEquals(['thingId' => $id], $resolver->match('SOIRELY://TEST-THINGS/' . $id->toRfc4122() . '/notes'), 'the scheme and host match in any case');
        self::assertNull($resolver->match('soirely://test-things/' . $id->toRfc4122() . '/NOTES'));
        self::assertNull($resolver->match('soirely://test-things/' . $id->toRfc4122() . '/Notes'));
    }

    #[Test]
    public function theCanonicalSpellingLowersTheOriginAndKeepsThePathLiteral(): void
    {
        $resolver = self::resolverOf('Soirely://Test-Things/{thingId}/Notes');
        $id = Uuid::v7();

        self::assertSame('soirely://test-things/' . $id->toRfc4122() . '/Notes', $resolver->canonical(['thingId' => Uuid::fromString(Str\uppercase($id->toRfc4122()))]));
    }

    private static function resolverOf(string $template): Resolver
    {
        $service = new class {
            /** @return array<string, string> */
            public function read(): array
            {
                return [];
            }
        };

        return new Resolver(new AssistantResource($template, Permission::EventsRead, 'assistant.looked_at.event'), $service, new ReflectionMethod($service, 'read'));
    }
}
