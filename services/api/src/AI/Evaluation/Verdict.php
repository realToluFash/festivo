<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** What a check found, as its report row reads. */
enum Verdict: string
{
    case Pass = 'pass';

    /** The answer holds none of the assistant's own words, so no language was found, right or wrong. */
    case NothingToJudge = 'pass (nothing to judge)';

    case Fail = '**fail**';

    public function passed(): bool
    {
        return self::Fail !== $this;
    }
}
