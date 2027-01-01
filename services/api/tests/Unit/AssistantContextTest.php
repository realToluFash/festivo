<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\AI\Evaluation\Price;
use App\Enum\AssistantContext;
use App\Enum\Effort;
use App\Enum\PromptSection;
use FilesystemIterator;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\File;
use Psl\Filesystem;
use Psl\Hash;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;

/**
 * The guard for every context added after this one.
 *
 * A context is a product decision arriving with the feature it assists, which
 * means it will be added by somebody working on seating or on the run of show
 * and not on this. These are the three ways that goes wrong quietly.
 */
final class AssistantContextTest extends TestCase
{
    /** A prompt file changed is a change to every organisation's cached prefix: pin the new hash in the same commit once it is meant (sc-3986). */
    private const array PINNED = [
        'organiser' => '534b33d16cf70be6e2c7dc5cc636bd7f50cd37ba357bb5a22727f6586427e1ed',
        'overview' => '2e71f01582aede791a9a4e869d7e5a45829f1173e1deb13d3501078707d4382f',
        'seating' => 'f1eb43878bb093c45ea3e70462be334b51f9b64cd7e4490d720f9aba10f85e30',
        'messages' => 'ebe6f22f0d9cea47a15b1d57c56b879942a832785f9cb4a16b36dd1885fce398',
        'schedule' => '478353bea25885b5b0848e137be12e50235a459ff613066fe83a7a475173df80',
        'budget' => '6905ea84460fe73341bae49e28bb5e81c85dc598ec04dda69995147650d3966c',
        'enquiry_event' => 'c8613b18e408e5794ae2d881cc6999380a29bd3cba358b9220682a8e51b854f7',
        'floor_plan' => 'd789decdf962875dc7a6bd0c818d51b70a8541155bf4de17fdce3e1be21841ed',
    ];

    /** sc-3987, "Decided, 12 Dec": the organiser's row is sc-141594's measurement. */
    #[Test]
    public function theOrganiserRunsOnItsMeasuredRow(): void
    {
        self::assertEquals(
            ['primary' => ['claude-haiku-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::Low], 'timeoutSeconds' => 20],
            AssistantContext::Organiser->models(),
        );
        self::assertSame(40, AssistantContext::Organiser->worstCaseSeconds());
    }

    /** sc-3987, "Decided, 21 Oct": Seating's row, whose worst case is 180 s. */
    #[Test]
    public function seatingRunsOnItsDeclaredRow(): void
    {
        self::assertEquals(
            ['primary' => ['claude-opus-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::High], 'timeoutSeconds' => 90],
            AssistantContext::Seating->models(),
        );
        self::assertSame(180, AssistantContext::Seating->worstCaseSeconds());
    }

    /** sc-3987, "Decided, 21 Oct": Messages' row, whose worst case is 60 s. */
    #[Test]
    public function messagesRunsOnItsDeclaredRow(): void
    {
        self::assertEquals(
            ['primary' => ['claude-sonnet-5-5', Effort::Medium], 'fallback' => ['claude-opus-5-5', Effort::Low], 'timeoutSeconds' => 30],
            AssistantContext::Messages->models(),
        );
        self::assertSame(60, AssistantContext::Messages->worstCaseSeconds());
    }

    /** sc-3987, "Decided, 21 Oct": Run of show's row, whose worst case is 120 s (sc-3995). */
    #[Test]
    public function scheduleRunsOnTheRunOfShowRow(): void
    {
        self::assertEquals(
            ['primary' => ['claude-opus-5-5', Effort::Medium], 'fallback' => ['claude-sonnet-5-5', Effort::High], 'timeoutSeconds' => 60],
            AssistantContext::Schedule->models(),
        );
        self::assertSame(120, AssistantContext::Schedule->worstCaseSeconds());
    }

    /** sc-108: sc-3987's table, its Decided 21 Oct; a turn's worst case is a minute. */
    #[Test]
    public function theBudgetRunsOnItsDeclaredRow(): void
    {
        self::assertEquals(
            ['primary' => ['claude-sonnet-5-5', Effort::Medium], 'fallback' => ['claude-opus-5-5', Effort::Low], 'timeoutSeconds' => 30],
            AssistantContext::Budget->models(),
        );
        self::assertSame(60, AssistantContext::Budget->worstCaseSeconds());
        self::assertFalse(AssistantContext::Budget->readsNeedCodes());
    }

    /** One model's overload must not take both attempts down. */
    #[Test]
    public function everyContextFallsBackToAnotherTier(): void
    {
        foreach (AssistantContext::cases() as $context) {
            $models = $context->models();
            $tier = static fn (string $model): string => Str\split($model, '-')[1] ?? $model;

            self::assertNotSame($tier($models['primary'][0]), $tier($models['fallback'][0]), $context->value);
        }
    }

    /** The spend check prices a model with no rate at the dearest, so a dearer one in use would be under-counted (sc-80909). */
    #[Test]
    public function everyModelAContextUsesHasARateNoneAboveTheDearest(): void
    {
        $dearest = Price::ofOrDearest(null);

        foreach (AssistantContext::cases() as $context) {
            $models = $context->models();

            foreach ([$models['primary'][0], $models['fallback'][0]] as $model) {
                $price = Price::of($model);
                self::assertNotNull($price, "{$context->value} uses {$model}, which has no rate in Price");

                foreach (Vec\filter_nulls([$price, $price->longPrompt]) as $rate) {
                    self::assertGreaterThanOrEqual($rate->input, $dearest->input, "{$model}'s input rate is above the dearest");
                    self::assertGreaterThanOrEqual($rate->cacheWrite, $dearest->cacheWrite, "{$model}'s cache write rate is above the dearest");
                    self::assertGreaterThanOrEqual($rate->cacheRead, $dearest->cacheRead, "{$model}'s cache read rate is above the dearest");
                    self::assertGreaterThanOrEqual($rate->output, $dearest->output, "{$model}'s output rate is above the dearest");
                }
            }
        }
    }

    #[Test]
    public function everyContextsPromptVersionIsPinned(): void
    {
        foreach (AssistantContext::cases() as $context) {
            self::assertSame(self::PINNED[$context->value], $context->promptVersion(), "{$context->value}'s prompt files changed");
        }
    }

    #[Test]
    public function theVersionIsTheSha256OfTheFilesAsTheySit(): void
    {
        $context = AssistantContext::Organiser;
        $files = [$context->path(), ...Vec\map($context->sections(), static fn (PromptSection $section): string => $section->path())];

        self::assertSame(Hash\hash(Str\join(Vec\map($files, static fn (string $file): string => File\read(Type\non_empty_string()->assert($file))), ''), Hash\Algorithm::Sha256), $context->promptVersion());
        self::assertMatchesRegularExpression('/^[0-9a-f]{64}$/', $context->promptVersion());
    }

    #[Test]
    public function noPhpFileUnderSrcHoldsASentenceOfAPrompt(): void
    {
        $sentences = Vec\filter(
            Vec\flat_map(
                Filesystem\read_directory(AssistantContext::DIRECTORY),
                static fn (string $file): array => Regex\split(self::flattened(File\read(Type\non_empty_string()->assert($file))), '/(?<=[.?!]) /'),
            ),
            static fn (string $sentence): bool => Iter\count(Str\split($sentence, ' ')) >= 4 && !Str\contains($sentence, '{'),
        );

        self::assertNotEmpty($sentences);
        $php = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(Filesystem\get_directory(Filesystem\get_directory(AssistantContext::DIRECTORY)), FilesystemIterator::SKIP_DOTS));

        foreach ($php as $path => $file) {
            if (!$file instanceof SplFileInfo || 'php' !== $file->getExtension()) {
                continue;
            }

            $source = Regex\replace(self::flattened(File\read(Type\non_empty_string()->assert($path))), '/[\'"] ?\. ?[\'"]/', '');

            foreach ($sentences as $sentence) {
                self::assertStringNotContainsString($sentence, $source, "{$path} holds prompt text");
            }
        }
    }

    #[Test]
    public function everyContextHasASubstantialSystemPrompt(): void
    {
        foreach (AssistantContext::cases() as $context) {
            // A placeholder prompt is worse than none: the assistant answers
            // confidently with no idea what product it is in.
            self::assertGreaterThan(
                200,
                \strlen(\trim($context->systemPrompt())),
                "{$context->value} has no real system prompt",
            );
        }
    }

    /**
     * Two contexts billed under one name is a meter that cannot separate them,
     * and the previous build's version of this mistake double-charged every
     * assisted action.
     */
    #[Test]
    public function everyContextIsBilledUnderItsOwnName(): void
    {
        $features = Vec\map(
            AssistantContext::cases(),
            static fn (AssistantContext $c): string => $c->usageFeature(),
        );

        self::assertSame(Vec\unique($features), $features, 'Two contexts share a usage feature');
    }

    /**
     * Namespaced, so the meter can report everything the assistant costs
     * without listing each context by hand.
     */
    #[Test]
    public function everyUsageFeatureIsNamespacedUnderTheAssistant(): void
    {
        foreach (AssistantContext::cases() as $context) {
            self::assertStringStartsWith('assistant.', $context->usageFeature());
        }
    }

    private static function flattened(string $text): string
    {
        return Str\trim(Regex\replace($text, '/\s+/', ' '));
    }

    /**
     * The prompt is the cached prefix of every request in its context. A date,
     * a name or a count in it changes the prefix and bills the whole prompt
     * again — a cost regression with no symptom.
     */
    #[Test]
    public function noSystemPromptCarriesSomethingThatVariesPerRequest(): void
    {
        foreach (AssistantContext::cases() as $context) {
            $prompt = $context->systemPrompt();

            self::assertDoesNotMatchRegularExpression(
                '/\{\{|%[a-z_]+%|\$\{/',
                $prompt,
                "{$context->value} looks interpolated — per-request values belong in SystemPrompt",
            );
        }
    }
}
