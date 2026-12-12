<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Enum\ScheduledNotificationStatus;
use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Types whose due row is not fanned out to an audience but handed to their own code, which writes what goes (sc-3963). */
#[AutoconfigureTag(self::TAG)]
interface ReleasesDueInterface
{
    public const string TAG = 'app.releases_due';

    /** @return list<string> the type names it releases */
    public function types(): array;

    /** In the worker's transaction, holding the due row's lock: a cancel or an edit waits for it, or it sees theirs. */
    public function release(string $sourceId, DateTimeImmutable $now): void;

    /** The due row ended without going: its event finished, or it waited past its send_by. */
    public function stopped(string $sourceId, ScheduledNotificationStatus $status, DateTimeImmutable $now): void;

    /** The due row fell due, or was waiting, while Soirely had stopped its organisation's messages (sc-156159): it never goes. */
    public function messagesStopped(string $sourceId, DateTimeImmutable $now): void;
}
