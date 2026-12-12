<?php

declare(strict_types=1);

namespace App\Domain\Guest\Assistant;

use App\AI\Reference\ReferenceBook;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The one shape a guest reaches the model in: a reference, never a name (sc-3984). `seat` is absent without seating.read, so a guest the reader may not see seated never reads as unseated; the need codes are absent where they do no job. */
final readonly class GuestMapper
{
    /** @return array<string, mixed> */
    public function map(AssistantGuest $guest, ReferenceBook $references, bool $seating): array
    {
        return [
            'ref' => $references->of($guest->id, $guest->eventId),
            'companions' => Vec\map($guest->companions, static fn (Uuid $companion): string => $references->of($companion, $guest->eventId)),
            'group' => $guest->group,
            'reply' => $guest->reply->value,
            ...$seating ? ['seat' => $guest->seat] : [],
            ...$guest->needs ?? [],
        ];
    }
}
