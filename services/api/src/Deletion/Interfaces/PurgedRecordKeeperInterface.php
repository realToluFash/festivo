<?php

declare(strict_types=1);

namespace App\Deletion\Interfaces;

use App\Enum\DeletedKind;
use DateTimeImmutable;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** What must outlive a purge, and needs something of what is purged to do it. */
#[AutoconfigureTag(self::TAG)]
interface PurgedRecordKeeperInterface
{
    public const string TAG = 'app.purged_record_keeper';

    /**
     * Run before the rows go, in the transaction that deletes them.
     *
     * @param list<string> $ids
     */
    public function keep(DeletedKind $kind, array $ids, DateTimeImmutable $purgedAt): void;
}
