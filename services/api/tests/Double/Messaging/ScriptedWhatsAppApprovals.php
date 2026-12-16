<?php

declare(strict_types=1);

namespace App\Tests\Double\Messaging;

use App\Domain\Messaging\Interfaces\WhatsAppApprovalsInterface;
use App\Enum\WhatsAppCategory;
use LogicException;
use Psl\Iter;
use Throwable;

final class ScriptedWhatsAppApprovals implements WhatsAppApprovalsInterface
{
    /** @var list<string> */
    public array $reads = [];

    /** @param list<array<string, WhatsAppCategory>|Throwable> $answers */
    public function __construct(private readonly array $answers)
    {
    }

    public function approvedCategories(string $template): array
    {
        $answer = $this->answers[Iter\count($this->reads)] ?? null;
        $this->reads[] = $template;

        if ($answer instanceof Throwable) {
            throw $answer;
        }

        return $answer ?? throw new LogicException('Unexpected WhatsApp approval lookup for ' . $template);
    }
}
