<?php

declare(strict_types=1);

namespace App\Enum;

use Psl\File;
use Psl\Str;

/** A section a turn adds to its context's prompt, kept as a file beside the contexts' own (sc-3986). */
enum PromptSection: string
{
    case Today = 'today';
    case Language = 'language';
    case LookingAt = 'looking-at';
    case NotShown = 'not-shown';
    case CostWithoutBudget = 'cost-without-budget';

    /** @return non-empty-string */
    public function path(): string
    {
        return AssistantContext::DIRECTORY . '/' . $this->value . '.md';
    }

    /** @param array<string, string> $values placeholder => value, the placeholder without its braces */
    public function filled(array $values): string
    {
        $text = Str\strip_suffix(File\read($this->path()), "\n");

        foreach ($values as $placeholder => $value) {
            $text = Str\replace($text, '{' . $placeholder . '}', $value);
        }

        return $text;
    }
}
