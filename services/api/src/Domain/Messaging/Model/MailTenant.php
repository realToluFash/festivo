<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Model;

final readonly class MailTenant
{
    public function __construct(
        public string $organisationId,
        public string $name,
    ) {
    }
}
