<?php

declare(strict_types=1);

namespace App\Domain\User;

use App\Entity\User;
use App\Enum\SupportPermission;
use App\Http\Access\Interfaces\SupportDirectoryInterface;
use App\Repository\SupportGrantRepository;

final readonly class SupportDirectory implements SupportDirectoryInterface
{
    public function __construct(
        private SupportGrantRepository $supportGrantRepository,
    ) {
    }

    public function holds(User $user, SupportPermission $permission): bool
    {
        return null !== $this->supportGrantRepository->findOneOf($user, $permission);
    }
}
