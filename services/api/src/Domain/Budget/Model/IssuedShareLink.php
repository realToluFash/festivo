<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\BudgetShareLink;
use SensitiveParameter;

/** A link just made, with the one copy of its token there will ever be. */
final readonly class IssuedShareLink
{
    public function __construct(
        public BudgetShareLink $link,
        #[SensitiveParameter]
        public string $token,
    ) {
    }
}
