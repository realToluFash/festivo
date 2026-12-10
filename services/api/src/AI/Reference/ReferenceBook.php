<?php

declare(strict_types=1);

namespace App\AI\Reference;

use App\Entity\AssistantGuestReference;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Symfony\Component\Uid\Uuid;

/** One conversation's references, `g` and a number drawn at random so neither a guest's id nor their place on the list can be read from it; the same guest keeps theirs for every turn (sc-3984). */
final class ReferenceBook
{
    /** The smallest range a number is drawn from; it widens with the book so a draw rarely meets a number already given. */
    private const int RANGE = 999;

    private const int WIDENING = 10;

    /** @var array<string, Uuid> guest id by reference */
    private array $guests = [];

    /** @var array<string, string> reference by guest id */
    private array $references = [];

    /**
     * @param list<AssistantGuestReference>        $issued what earlier turns gave
     * @param Closure(string, Uuid, Uuid): ?string $keep   records a new reference, its guest and their event, and answers the reference the guest holds, or null when another guest holds this one
     * @param Closure(int, int): int               $draw   a number between the two, both included
     */
    public function __construct(
        array $issued,
        private readonly Closure $keep,
        private readonly Closure $draw,
    ) {
        foreach ($issued as $reference) {
            $this->guests[$reference->getReference()] = $reference->getGuestId();
            $this->references[$reference->getGuestId()->toRfc4122()] = $reference->getReference();
        }
    }

    public function of(Uuid $guestId, Uuid $eventId): string
    {
        $known = $this->references[$guestId->toRfc4122()] ?? null;

        if (null !== $known) {
            return $known;
        }

        do {
            $drawn = 'g' . ($this->draw)(1, Math\maxva(self::RANGE, self::WIDENING * (Iter\count($this->guests) + 1)));
            $reference = isset($this->guests[$drawn]) ? null : ($this->keep)($drawn, $guestId, $eventId);
        } while (null === $reference);

        $this->guests[$reference] = $guestId;
        $this->references[$guestId->toRfc4122()] = $reference;

        return $reference;
    }

    /** The guest a reference this conversation gave stands for, null for one it never gave. */
    public function guestOf(string $reference): ?Uuid
    {
        return $this->guests[Str\lowercase($reference)] ?? null;
    }
}
