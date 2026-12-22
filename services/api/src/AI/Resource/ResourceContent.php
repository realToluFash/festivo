<?php

declare(strict_types=1);

namespace App\AI\Resource;

/** What a resource read: the data the model gets, the Looked at label the person gets when it is not the one the resource declares (sc-3984), and the fields it left out because the person may not see them (sc-3992). */
final readonly class ResourceContent
{
    /**
     * @param array<string, mixed>      $data
     * @param array<string, int|string> $parameters the label's
     * @param list<string>              $withheld   fields the person's access leaves out
     */
    public function __construct(
        public array $data,
        public ?string $label = null,
        public array $parameters = [],
        public array $withheld = [],
    ) {
    }
}
