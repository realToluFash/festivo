<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Interfaces\InboundMailStoreInterface;
use DateInterval;
use Psr\Clock\ClockInterface;

/** Deletes the raw mail still held after its reply was refused, could not be read or could not be cleaned up (sc-218916). A bucket's lifecycle rule promises no time, so the seven-day limit is kept here. */
final readonly class RawReplyEraser
{
    /** A day short of the seven allowed, so a day of failed runs still leaves a run in time. */
    public const string KEPT = 'P6D';

    public function __construct(
        private InboundMailStoreInterface $inboundMailStore,
        private ClockInterface $clock,
    ) {
    }

    /** @throws MailProviderUnavailable */
    public function eraseDue(): int
    {
        return $this->inboundMailStore->deleteReceivedBefore($this->clock->now()->sub(new DateInterval(self::KEPT)));
    }
}
