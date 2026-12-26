<?php

declare(strict_types=1);

namespace App\Http\Access;

use Attribute;

/** What the short session given to somebody deleting their account may reach. It reaches nothing else, public routes included (sc-206806). */
#[Attribute(Attribute::TARGET_CLASS | Attribute::TARGET_METHOD)]
final readonly class OpenToAccountDeletion
{
}
