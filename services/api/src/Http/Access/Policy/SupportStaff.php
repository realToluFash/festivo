<?php

declare(strict_types=1);

namespace App\Http\Access\Policy;

use App\Enum\SupportPermission;
use Attribute;

/** A signed-in member of Soirely's staff holding the permission (epic 39). Anybody else gets a 404, so the route is not confirmed to exist. */
#[Attribute(Attribute::TARGET_CLASS | Attribute::TARGET_METHOD)]
final readonly class SupportStaff implements Policy
{
    public function __construct(
        public SupportPermission $permission,
    ) {
    }
}
