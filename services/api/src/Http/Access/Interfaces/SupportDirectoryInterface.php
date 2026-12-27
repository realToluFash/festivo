<?php

declare(strict_types=1);

namespace App\Http\Access\Interfaces;

use App\Entity\User;
use App\Enum\SupportPermission;

/** Which Soirely accounts act for customers as staff (epic 39). */
interface SupportDirectoryInterface
{
    public function holds(User $user, SupportPermission $permission): bool;
}
