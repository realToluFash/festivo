<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

/** A message Amazon SNS signed, for the topic it was checked against. */
final readonly class SnsMessage
{
    /** @param ?string $subscribeUrl set only on the message that asks for a new subscription to be confirmed */
    public function __construct(
        public string $body,
        public ?string $subscribeUrl,
    ) {
    }
}
