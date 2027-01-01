<?php

declare(strict_types=1);

namespace App\AI;

use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Locale\DayAndMonth;
use DateTimeImmutable;
use Throwable;

/** No included draft is left and the credits do not cover one (sc-3989), worded alike wherever a draft is asked for. */
final class DraftingRefusal
{
    /** @param DateTimeImmutable $backOn the day included drafts come back, in the organisation's time zone */
    public static function until(DateTimeImmutable $backOn, string $locale, DateTimeImmutable $now, ?Throwable $previous = null): ApiException
    {
        return new ApiException(
            ErrorCode::DraftingOff,
            'assistant.drafting_off',
            [],
            $previous,
            members: ['backOn' => $backOn->format('Y-m-d')],
            parameters: ['{date}' => DayAndMonth::words($backOn, $backOn->getTimezone()->getName(), $locale, $now)],
        );
    }
}
