<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\Iter;
use Psl\Vec;

/** What Reminders to answer asks a guest for (sc-3974), in the order one message lists them: the reply, the names for their places, their meals. */
enum AnswerDue: string
{
    case Reply = 'reply';
    case NotSure = 'notSure';
    case Names = 'names';
    case Meals = 'meals';

    /**
     * @param list<self> $dues
     *
     * @return list<self>
     */
    public static function ordered(array $dues): array
    {
        return Vec\filter(self::cases(), static fn (self $case): bool => Iter\contains($dues, $case));
    }
}
