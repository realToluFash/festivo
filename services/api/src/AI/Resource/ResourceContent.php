<?php

declare(strict_types=1);

namespace App\AI\Resource;

/** What a resource read: the data the model gets, and the Looked at label the person gets, when it is not the one the resource declares (sc-3984). */
final readonly class ResourceContent
{
    /**
     * @param array<string, mixed>      $data
     * @param array<string, int|string> $parameters the label's
     */
    public function __construct(
        public array $data,
        public ?string $label = null,
        public array $parameters = [],
    ) {
    }
}
