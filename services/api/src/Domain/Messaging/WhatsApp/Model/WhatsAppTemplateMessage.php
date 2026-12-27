<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp\Model;

use App\Domain\Messaging\WhatsApp\WhatsAppParameter;
use App\Enum\WhatsAppCategory;
use Psl\Vec;

/** One approved template as it goes to one number: its body's parameters in order, each made one line as Meta requires, and the parameter its URL button ends with. */
final readonly class WhatsAppTemplateMessage
{
    /** @var list<string> */
    public array $body;

    /**
     * @param list<string>                                   $body
     * @param list<string>                                   $quickReplies
     * @param ?array{yes: string, no: string, maybe: string} $answerLabels
     */
    public function __construct(
        public string $name,
        public string $language,
        array $body,
        public ?string $button = null,
        /** the category Meta approved this template in for this language, when it is not the notice's (sc-45251) */
        public ?WhatsAppCategory $category = null,
        public bool $categoryConfirmed = false,
        public array $quickReplies = [],
        public ?array $answerLabels = null,
    ) {
        $this->body = Vec\map($body, WhatsAppParameter::of(...));
    }
}
