<?php

declare(strict_types=1);

namespace App\AI;

use App\AI\Model\Drafting;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Throwable;

/** Too few credits for a floor plan (sc-3996), refused with the price and the balance read as it was refused, so the panel's cost line shows both. */
final class FloorPlanCredits
{
    public const string TOOL = 'propose_room';

    public static function short(Drafting $drafting, ?Throwable $previous = null): ApiException
    {
        return new ApiException(
            ErrorCode::FloorPlanCredits,
            'assistant.floor_plan_credits',
            [],
            $previous,
            members: ['creditsNeeded' => $drafting->creditsPerDraft, 'creditsLeft' => $drafting->creditsLeft],
            parameters: ['{needed}' => (string) $drafting->creditsPerDraft, '{left}' => (string) $drafting->creditsLeft],
        );
    }
}
