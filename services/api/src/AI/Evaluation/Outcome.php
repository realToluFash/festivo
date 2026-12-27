<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** How a question's turn ended: with an answer the checks judge, a refusal (`stop_reason: "refusal"`), or no answer at all, an error or a timeout after the client's own retries (sc-141594). */
enum Outcome: string
{
    case Answered = 'answered';
    case Refused = 'refused';
    case Failed = 'failed';
}
