<?php

declare(strict_types=1);

namespace App\Domain\Guest\Assistant;

use App\AI\Interfaces\GuestNamesInterface;
use App\AI\Reference\ReadableGuest;
use App\Repository\GuestRepository;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

final readonly class GuestNames implements GuestNamesInterface
{
    public function __construct(
        private GuestRepository $guestRepository,
    ) {
    }

    public function onListsIn(Uuid $organisationId, ?array $eventIds): array
    {
        return Vec\map(
            $this->guestRepository->findNamesOnListsIn($organisationId, $eventIds),
            static fn (array $row): ReadableGuest => new ReadableGuest($row['id'], $row['eventId'], $row['fullName'], $row['greetAs']),
        );
    }
}
