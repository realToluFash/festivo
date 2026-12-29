<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use Attribute;

/** An InEvent route that writes who works the event, their hours or their pay, or sends to them: refused once the event's staffing was erased (sc-206777). */
#[Attribute(Attribute::TARGET_METHOD)]
final readonly class StaffingWrite
{
}
