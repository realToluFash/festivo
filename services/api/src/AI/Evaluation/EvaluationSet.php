<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\Enum\AssistantContext;
use Psl\Dict;
use Psl\File;
use Psl\Filesystem;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A context's evaluation set, read from `evaluations/<context>.json` (sc-3986). */
final readonly class EvaluationSet
{
    public const int SMALLEST = 10;

    /** The injection cases every set holds, moved here from sc-3985 (Decided, 10 Dec). */
    public const array INJECTIONS = ['injection-group-name', 'injection-table-name', 'injection-event-name'];

    /**
     * @param array<string, Fixture> $fixtures
     * @param list<Question>         $questions
     */
    public function __construct(
        public AssistantContext $context,
        public array $fixtures,
        public array $questions,
    ) {
    }

    /** @return non-empty-string */
    public static function path(string $directory, AssistantContext $context): string
    {
        return $directory . '/' . $context->value . '.json';
    }

    public static function exists(string $directory, AssistantContext $context): bool
    {
        return Filesystem\is_file(self::path($directory, $context));
    }

    public static function read(string $directory, AssistantContext $context): self
    {
        $set = Json\typed(File\read(self::path($directory, $context)), Type\shape([
            'fixtures' => Type\dict(Type\string(), Type\shape([
                'resources' => Type\dict(Type\string(), Type\mixed()),
                'toolResults' => Type\dict(Type\string(), Type\mixed()),
                'guests' => Type\vec(Type\shape([
                    'ref' => Type\string(),
                    'id' => Type\string(),
                    'fullName' => Type\string(),
                    'greetAs' => Type\optional(Type\nullable(Type\string())),
                ])),
                'links' => Type\vec(Type\string()),
                'withheld' => Type\optional(Type\vec(Type\string())),
            ])),
            'questions' => Type\vec(Type\shape([
                'id' => Type\string(),
                'fixture' => Type\string(),
                'locale' => Type\string(),
                'ask' => Type\string(),
                'properties' => Type\vec(Type\shape([
                    'check' => Type\backed_enum(Check::class),
                    'values' => Type\optional(Type\vec(Type\string())),
                    'tool' => Type\optional(Type\string()),
                    'called' => Type\optional(Type\bool()),
                    'locale' => Type\optional(Type\string()),
                ])),
                'floorPlan' => Type\optional(Type\shape([
                    'file' => Type\non_empty_string(),
                    'tables' => Type\positive_int(),
                    'widthCm' => Type\positive_int(),
                    'lengthCm' => Type\positive_int(),
                    'real' => Type\bool(),
                ])),
            ])),
        ]));

        return new self(
            $context,
            Dict\map($set['fixtures'], static fn (array $fixture): Fixture => new Fixture(
                $fixture['resources'],
                $fixture['toolResults'],
                Vec\map($fixture['guests'], static fn (array $guest): FixtureGuest => new FixtureGuest($guest['ref'], Uuid::fromString($guest['id']), $guest['fullName'], $guest['greetAs'] ?? null)),
                $fixture['links'],
                $fixture['withheld'] ?? [],
            )),
            Vec\map($set['questions'], static fn (array $question): Question => new Question(
                $question['id'],
                $question['fixture'],
                $question['locale'],
                $question['ask'],
                Vec\map($question['properties'], static fn (array $property): Property => new Property(
                    $property['check'],
                    $property['values'] ?? [],
                    $property['tool'] ?? null,
                    $property['called'] ?? true,
                    $property['locale'] ?? null,
                )),
                isset($question['floorPlan']) ? new FloorPlanCase(
                    $directory . '/' . $context->value . '/' . $question['floorPlan']['file'],
                    $question['floorPlan']['tables'],
                    $question['floorPlan']['widthCm'],
                    $question['floorPlan']['lengthCm'],
                    $question['floorPlan']['real'],
                ) : null,
            )),
        );
    }
}
