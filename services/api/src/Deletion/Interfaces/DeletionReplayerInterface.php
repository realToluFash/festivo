<?php

declare(strict_types=1);

namespace App\Deletion\Interfaces;

use App\Deletion\Model\RecordedDeletion;
use App\Enum\RecordedDeletionKind;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Puts one kind of thing back as its latest recorded deletion left it, in a database restored from a backup (sc-156088). */
#[AutoconfigureTag(self::TAG)]
interface DeletionReplayerInterface
{
    public const string TAG = 'app.deletion_replayer';

    public function replays(RecordedDeletionKind $kind): bool;

    /**
     * Run in a transaction with deleted things in sight; flushing is the caller's. Told of nobody: they were told when it happened.
     *
     * @return int how many it changed; one the database does not hold, or holds so already, is none
     */
    public function replay(RecordedDeletion $deletion): int;
}
