<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

final readonly class BeforeYouComeBlock
{
    /** @param list<BeforeYouComeRow> $rows */
    private function __construct(
        public BeforeYouComeBlockStyle $style,
        public array $rows,
    ) {
    }

    public static function line(BeforeYouComeRow $row): self
    {
        return new self(BeforeYouComeBlockStyle::Line, [$row]);
    }

    /** @param list<BeforeYouComeRow> $rows */
    public static function owes(array $rows): self
    {
        return new self(BeforeYouComeBlockStyle::Owes, $rows);
    }

    /** @param list<BeforeYouComeRow> $rows */
    public static function of(array $rows): self
    {
        return new self(BeforeYouComeBlockStyle::Block, $rows);
    }

    public static function foot(BeforeYouComeRow $row): self
    {
        return new self(BeforeYouComeBlockStyle::Foot, [$row]);
    }

    public function isFoot(): bool
    {
        return BeforeYouComeBlockStyle::Foot === $this->style;
    }

    public function isOwes(): bool
    {
        return BeforeYouComeBlockStyle::Owes === $this->style;
    }
}
