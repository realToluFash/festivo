<?php

declare(strict_types=1);

namespace App\Tests\Double;

use Sentry\Event;
use Sentry\Transport\Result;
use Sentry\Transport\ResultStatus;
use Sentry\Transport\TransportInterface;

final class RecordingSentryTransport implements TransportInterface
{
    /** @var list<Event> */
    public array $sent = [];

    public function send(Event $event): Result
    {
        $this->sent[] = $event;

        return new Result(ResultStatus::success(), $event);
    }

    public function close(?int $timeout = null): Result
    {
        return new Result(ResultStatus::success());
    }
}
