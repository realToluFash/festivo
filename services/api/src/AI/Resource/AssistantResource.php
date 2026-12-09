<?php

declare(strict_types=1);

namespace App\AI\Resource;

use App\Enum\Permission;
use Attribute;

/** Makes a public method on any service the reader of every URI its RFC 6570 template matches; each `{name}` is a `Uuid` parameter of that name, and a `ToolScope` among them is the asking person's reach (sc-78). */
#[Attribute(Attribute::TARGET_METHOD)]
final readonly class AssistantResource
{
    public function __construct(
        public string $uriTemplate,
        public Permission $permission,
    ) {
    }
}
