<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Model;

use App\Entity\Event;

final readonly class EarlierPreview
{
    /**
     * @param string            $seal  changes whenever anything the preview shows does, so a confirmation can say which preview it was given on
     * @param list<EarlierItem> $items by their new start
     */
    public function __construct(
        public Event $source,
        public bool $finished,
        public string $seal,
        public array $items,
    ) {
    }
}
