<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\BudgetShareLink;
use SensitiveParameter;

/** A link and its token, as made or as rebuilt from its seed; `made` says which (sc-1300). */
final readonly class IssuedShareLink
{
    public function __construct(
        public BudgetShareLink $link,
        #[SensitiveParameter]
        public string $token,
        public bool $made = true,
    ) {
    }
}
