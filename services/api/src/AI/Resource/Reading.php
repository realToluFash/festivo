<?php

declare(strict_types=1);

namespace App\AI\Resource;

use App\AI\Reference\ReferenceBook;

/** What one turn's resources share: the conversation's references, whether its context reads need codes, the language its Looked at labels are in, and the rows it may still send (sc-3984). A resource method takes it by naming a parameter of this type. */
final class Reading
{
    /** Guests sent as rows in one turn, across every resource it names, so an organisation's chat naming twenty events' lists is bounded too. A product call to bound what a turn costs, to be revisited once sc-3989 meters real turns (9 Dec). */
    public const int ROWS = 500;

    private int $rowsLeft = self::ROWS;

    public function __construct(
        public readonly ReferenceBook $references,
        public readonly bool $readsNeedCodes,
        public readonly string $locale,
    ) {
    }

    public function rowsLeft(): int
    {
        return $this->rowsLeft;
    }

    /** Takes that many rows when they fit in what is left, and answers whether they did; a list that does not fit goes as counts. */
    public function takeRows(int $rows): bool
    {
        if ($rows > $this->rowsLeft) {
            return false;
        }

        $this->rowsLeft -= $rows;

        return true;
    }
}
