<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Enum\WhatsAppCategory;

interface WhatsAppApprovalsInterface
{
    /** @return array<string, WhatsAppCategory> */
    public function approvedCategories(string $template): array;
}
