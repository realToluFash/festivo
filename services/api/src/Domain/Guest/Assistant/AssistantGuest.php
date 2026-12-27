<?php

declare(strict_types=1);

namespace App\Domain\Guest\Assistant;

use App\Enum\GuestReply;
use Symfony\Component\Uid\Uuid;

/** One person on a guest list as the assistant may know them: never a name, a contact or anything they typed (sc-3984). */
final readonly class AssistantGuest
{
    /**
     * @param list<Uuid>                         $companions their companions' ids, none for a companion
     * @param ?array{kind: string, name: string} $seat       null when unseated, or when the reader may not see seats
     * @param ?array<string, list<string>>       $needs      codes by field, null when this context or reader does not get them
     */
    public function __construct(
        public Uuid $id,
        public Uuid $eventId,
        public array $companions,
        public ?string $group,
        public GuestReply $reply,
        public ?array $seat,
        public ?array $needs,
    ) {
    }
}
