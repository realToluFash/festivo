<?php

declare(strict_types=1);

namespace App\AI\Resource;

final readonly class ReadResources
{
    /**
     * @param list<string> $uris     resolved, in the order named, each once
     * @param ?string      $section  the prompt's section as it goes to the model, null when nothing was named
     * @param list<string> $lookedAt one label per URI, in the same order, in the request's language
     */
    public function __construct(
        public array $uris,
        public ?string $section,
        public array $lookedAt,
    ) {
    }
}
