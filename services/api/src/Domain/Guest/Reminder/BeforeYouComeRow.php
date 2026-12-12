<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

/** One line of Before you come's email, which its plain-text and HTML parts each draw their own way (sc-160229). */
final readonly class BeforeYouComeRow
{
    private function __construct(
        public string $kind,
        public string $text,
        public ?string $url = null,
    ) {
    }

    public static function heading(string $text): self
    {
        return new self('heading', $text);
    }

    public static function text(string $text): self
    {
        return new self('text', $text);
    }

    public static function quiet(string $text): self
    {
        return new self('quiet', $text);
    }

    public static function item(string $text): self
    {
        return new self('item', $text);
    }

    public static function link(string $text, string $url): self
    {
        return new self('link', $text, $url);
    }

    public static function button(string $text, string $url): self
    {
        return new self('button', $text, $url);
    }

    public static function strongButton(string $text, string $url): self
    {
        return new self('strong', $text, $url);
    }

    public function isButton(): bool
    {
        return 'button' === $this->kind || 'strong' === $this->kind;
    }
}
