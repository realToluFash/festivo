<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms\Model;

/** One guest's text as the preview shows it, with what it costs to carry and whether it is that number's first from the organisation. */
final readonly class SmsPreview
{
    public function __construct(
        public string $text,
        public SmsCount $count,
        public bool $first,
    ) {
    }
}
