<?php

declare(strict_types=1);

namespace App\Enum;

/** How a shift notice reaches a person on the staff (sc-96965): push, else a text, never both. */
enum ShiftNoticeRoute: string
{
    case Push = 'push';
    case Text = 'text';
    /** No push, and their number stopped texts: sent nothing, and their row says Stopped texts. */
    case Stopped = 'stopped';
    /** Neither push nor a mobile number: Can't be reached. */
    case None = 'none';

    public function reaches(): bool
    {
        return self::Push === $this || self::Text === $this;
    }
}
