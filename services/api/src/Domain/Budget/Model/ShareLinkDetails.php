<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\Payer;
use App\Enum\CostCategory;
use App\Enum\ShareScope;
use DateTimeImmutable;
use SensitiveParameter;

/** A share link as Create a link asks for it, checked (sc-94): `category` only on a category's link, `payer` only on a payer's. */
final readonly class ShareLinkDetails
{
    public function __construct(
        public ShareScope $scope,
        public ?CostCategory $category,
        public ?Payer $payer,
        public ?DateTimeImmutable $endsOn,
        #[SensitiveParameter]
        public ?string $passphrase,
    ) {
    }
}
