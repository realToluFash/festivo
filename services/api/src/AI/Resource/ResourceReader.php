<?php

declare(strict_types=1);

namespace App\AI\Resource;

use App\AI\Reference\NameSwap;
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

        return new ReadResources(
            Vec\keys($found),
            self::section(Dict\map($read, static fn (ResourceContent $content): mixed => $content->data), $names),
            Vec\map_with_key($read, fn (string $uri, ResourceContent $content): string => $this->translator->trans(
                $content->label ?? $found[$uri][0]->declaration->lookedAt,
                $content->parameters,
                null,
                $locale,
            )),
        );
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
