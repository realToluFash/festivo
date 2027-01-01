<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\MatchCandidate;
use Psl\Iter;
use Psl\Vec;

/** Of several guests holding one address or number (sc-3976): the one Soirely last messaged there, else the one added most recently. */
final readonly class InboundMatchRule
{
    /** @param list<MatchCandidate> $candidates */
    public static function pick(array $candidates): ?MatchCandidate
    {
        $messaged = Vec\filter($candidates, static fn (MatchCandidate $candidate): bool => null !== $candidate->lastMessagedAt);
        $pool = [] === $messaged ? $candidates : $messaged;
        $sorted = Vec\sort($pool, static fn (MatchCandidate $one, MatchCandidate $other): int => [$other->lastMessagedAt, $other->addedAt, $other->guestId] <=> [$one->lastMessagedAt, $one->addedAt, $one->guestId]);

        return Iter\first($sorted);
    }
}
