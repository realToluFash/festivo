<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Model;

use App\Entity\ScheduleItem;

/** Where Move puts an item on its track (sc-3894): To the start, To the end, or After an item. */
final readonly class MovePlace
{
    public const string START = 'start';

    public const string END = 'end';

    public const string AFTER = 'after';

    private function __construct(
        public string $to,
        public ?ScheduleItem $after,
    ) {
    }

    public static function start(): self
    {
        return new self(self::START, null);
    }

    public static function end(): self
    {
        return new self(self::END, null);
    }

    public static function after(ScheduleItem $item): self
    {
        return new self(self::AFTER, $item);
    }

    public function sameAs(self $other): bool
    {
        return $this->to === $other->to && $this->after === $other->after;
    }
}
