<?php

declare(strict_types=1);

namespace App\Domain\Billing\Account\Model;

/** Which choice an email about a billing account tells the owners of (sc-3944). */
enum MoveNotice: string
{
    case Joins = 'joins';
    case JoinsOnceSettled = 'joinsOnceSettled';
    case Joined = 'joined';
    case JoinCancelled = 'joinCancelled';
    case Leaves = 'leaves';
    case Left = 'left';
    case Kept = 'kept';
}
