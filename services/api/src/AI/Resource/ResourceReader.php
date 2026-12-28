<?php

declare(strict_types=1);

namespace App\AI\Resource;

use App\AI\Reference\NameSwap;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\PromptSection;
use App\Http\Exception\ApiException;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Reads the URIs a chat turn names, each through its resolver and the asking person's reach, into the prompt's "What the organiser is looking at" section with guest names swapped for references, and words each as a Looked at label in the request's language (sc-78, sc-3984). */
final readonly class ResourceReader
{
    public function __construct(
        private ResourceRegistry $registry,
        private TranslatorInterface $translator,
        private ToolReach $toolReach,
    ) {
    }

    /** @param list<string> $uris as the client named them */
    public function read(ToolScope $scope, AssistantContext $context, array $uris, Reading $reading, NameSwap $names, string $locale): ReadResources
    {
        $found = Dict\from_entries(Vec\map($uris, fn (string $uri): array => $this->find($context, $uri)));

        if ([] === $found) {
            return new ReadResources([], null, []);
        }

        $read = Dict\map($found, static fn (array $one): ResourceContent => $one[0]->read($scope, $reading, $one[1]));
        $section = self::section(Dict\map($read, static fn (ResourceContent $content): mixed => $content->data), $names);

        if ($context->saysWhatItCannotSee()) {
            $section .= "\n\n" . self::notShown($this->withheld($scope, $context, $read));
        }

        return new ReadResources(
            Vec\keys($found),
            $section,
            Vec\map_with_key($read, fn (string $uri, ResourceContent $content): string => $this->translator->trans(
                $content->label ?? $found[$uri][0]->declaration->lookedAt,
                $content->parameters,
                null,
                $locale,
            )),
        );
    }

    /**
     * Each of the context's resources the person may not read on this event, then each field a resource read left out.
     *
     * @param array<string, ResourceContent> $read by URI
     *
     * @return list<string>
     */
    private function withheld(ToolScope $scope, AssistantContext $context, array $read): array
    {
        $eventId = $scope->eventId?->toRfc4122() ?? '';
        $resources = Vec\filter_nulls(Vec\map($context->resourceTemplates(), function (string $template) use ($scope, $eventId): ?string {
            $resolver = $this->registry->all()[$template] ?? null;

            return null === $resolver || $this->toolReach->holdsOnScopeEvent($scope, $resolver->declaration->permission) ? null : Str\replace($template, '{eventId}', $eventId);
        }));
        $fields = Vec\flat_map(Vec\keys($read), static fn (string $uri): array => Vec\map($read[$uri]->withheld, static fn (string $field): string => $uri . ' ' . $field));

        return [...$resources, ...$fields];
    }

    /** @param list<string> $withheld what the person's access left out, a resource or a resource and its field each */
    public static function notShown(array $withheld): string
    {
        return PromptSection::NotShown->filled(['withheld' => Str\join(Vec\map([] === $withheld ? ['none'] : $withheld, static fn (string $line): string => '- ' . $line), "\n")]);
    }

    /** @param array<string, mixed> $data what each URI read, by URI */
    public static function section(array $data, NameSwap $names): string
    {
        return PromptSection::LookingAt->filled([
            'data' => Str\join(Vec\map_with_key($data, static fn (string $uri, mixed $read): string => $uri . "\n" . Json\encode($names->value($read), pretty: true)), "\n\n"),
        ]);
    }

    /** @return array{string, array{Resolver, array<string, Uuid>}} the URI in canonical form, then what reads it */
    private function find(AssistantContext $context, string $uri): array
    {
        foreach ($context->resourceTemplates() as $template) {
            $resolver = $this->registry->all()[$template] ?? null;
            $ids = $resolver?->match($uri);

            if (null !== $resolver && null !== $ids) {
                return [$resolver->canonical($ids), [$resolver, $ids]];
            }
        }

        throw new ApiException(ErrorCode::BadRequest, 'assistant.resource_unknown', parameters: ['{uri}' => $uri]);
    }
}
