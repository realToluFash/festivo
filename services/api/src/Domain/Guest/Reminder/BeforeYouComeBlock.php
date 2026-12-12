<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

final readonly class BeforeYouComeBlock
{
    /** @param list<BeforeYouComeRow> $rows */
    private function __construct(
        public string $style,
        public array $rows,
    ) {
    }

    public static function line(BeforeYouComeRow $row): self
    {
        return new self('line', [$row]);
    }

    /** @param list<BeforeYouComeRow> $rows */
    public static function owes(array $rows): self
    {
        return new self('owes', $rows);
    }

    /** @param list<BeforeYouComeRow> $rows */
    public static function of(array $rows): self
    {
        return new self('block', $rows);
    }

    public static function foot(BeforeYouComeRow $row): self
    {
        return new self('foot', [$row]);
    }

    public function isFoot(): bool
    {
        return 'foot' === $this->style;
    }

    public function isOwes(): bool
    {
        return 'owes' === $this->style;
    }
}
