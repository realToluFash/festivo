<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Reference\ReadableGuest;
use Symfony\Component\Uid\Uuid;

interface GuestNamesInterface
{
    /**
     * The names on these events' lists, every event of the organisation for null: hosts and companions still on a list and not erased (sc-3984).
     *
     * @param list<Uuid>|null $eventIds
     *
     * @return list<ReadableGuest>
     */
    public function onListsIn(Uuid $organisationId, ?array $eventIds): array;
}
