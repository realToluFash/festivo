<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Exception\CeilingUnkept;
use App\AI\Exception\FloorPlanMissing;
use App\AI\Interfaces\AssistantInterface;
use App\AI\Model\Setting;
use App\Enum\AssistantContext;
use Closure;
use Psl\Iter;
use Psl\Str;

/** Asks a set's questions in turn under a ceiling: nothing is sent once the tally from each response reaches it, nor after the first five when they project over it (sc-141594). */
final readonly class SetRunner
{
    public const int PROJECTED_AFTER = 5;

    public function __construct(
        private Evaluator $evaluator,
    ) {
    }

    /**
     * @param list<Question>         $questions
     * @param array<string, Fixture> $fixtures
     * @param Closure(string): void  $progress
     *
     * @throws CeilingUnkept    when a ceiling is given for a model with no known price
     * @throws FloorPlanMissing when a floor plan is not here to send
     */
    public function run(AssistantInterface $assistant, Setting $setting, AssistantContext $context, array $questions, array $fixtures, ?Ceiling $ceiling, Closure $progress): SetRun
    {
        $price = Price::of($setting->model);

        if (null !== $ceiling && null === $price) {
            throw new CeilingUnkept(Str\format('No price is known for %s, so a ceiling cannot be kept.', $setting->model));
        }

        foreach ($questions as $question) {
            $question->floorPlan?->bytes();
        }

        $runs = [];
        $notRun = [];
        $stopped = null;
        $spent = 0.0;

        foreach ($questions as $question) {
            if (null === $stopped && null !== $ceiling && $spent >= $ceiling->usd) {
                $stopped = Str\format('The tally from each response reached the ceiling of USD %.2f, so nothing more was sent.', $ceiling->usd);
            }

            if (null !== $stopped) {
                $notRun[] = $question->id;

                continue;
            }

            $progress(Str\format('Asking %s…', $question->id));
            $run = $this->evaluator->run($assistant, $setting, $context, $question, $fixtures[$question->fixture]);
            $runs[] = $run;
            $spent += $run->usd($price) ?? 0.0;

            if (null !== $ceiling?->project && self::PROJECTED_AFTER === Iter\count($runs)) {
                $projection = $spent / self::PROJECTED_AFTER * Iter\count($questions) * $ceiling->project;
                $progress(Str\format('The first %d questions cost USD %.4f; the projection is USD %.2f.', self::PROJECTED_AFTER, $spent, $projection));

                if ($projection > $ceiling->usd) {
                    $stopped = Str\format('The first %d questions cost USD %.4f, so the set × %s projects to USD %.2f, over the ceiling of USD %.2f, and nothing more was sent.', self::PROJECTED_AFTER, $spent, (string) $ceiling->project, $projection, $ceiling->usd);
                }
            }
        }

        return new SetRun($price, $runs, $notRun, $stopped);
    }
}
