<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** The questions a set's run sent, and those it held back with why (sc-141594). */
final readonly class SetRun
{
    /**
     * @param list<QuestionRun> $runs
     * @param list<string>      $notRun
     */
    public function __construct(
        public ?Price $price,
        public array $runs,
        public array $notRun = [],
        public ?string $stopped = null,
    ) {
    }
}
