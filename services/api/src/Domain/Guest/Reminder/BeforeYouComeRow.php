<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

/** One line of Before you come's email, which its plain-text and HTML parts each draw their own way (sc-160229). */
final readonly class BeforeYouComeRow
{
    private function __construct(
        public BeforeYouComeRowKind $kind,
        public string $text,
        public ?string $url = null,
    ) {
    }

    public static function heading(string $text): self
    {
        return new self(BeforeYouComeRowKind::Heading, $text);
    }

    public static function text(string $text): self
    {
        return new self(BeforeYouComeRowKind::Text, $text);
    }

    public static function quiet(string $text): self
    {
        return new self(BeforeYouComeRowKind::Quiet, $text);
    }

    public static function item(string $text): self
    {
        return new self(BeforeYouComeRowKind::Item, $text);
    }

    public static function link(string $text, string $url): self
    {
        return new self(BeforeYouComeRowKind::Link, $text, $url);
    }

    public static function button(string $text, string $url): self
    {
        return new self(BeforeYouComeRowKind::Button, $text, $url);
    }

    public static function strongButton(string $text, string $url): self
    {
        return new self(BeforeYouComeRowKind::StrongButton, $text, $url);
    }
}
