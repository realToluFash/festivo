<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Model;

final readonly class ChosenItem
{
    public function __construct(
        public string $id,
        public bool $asItRan,
    ) {
    }
}
