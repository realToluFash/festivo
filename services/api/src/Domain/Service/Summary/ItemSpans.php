<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Entity\ServiceItem;
use App\Entity\ServiceStep;
use App\Enum\ItemState;
use DateTimeImmutable;
use Psl\Iter;

/** An item's states through the service: each step keeps what it changed as it stood before (sc-4029). */
final readonly class ItemSpans
{
    /**
     * @param list<array{at: DateTimeImmutable, was: array<array-key, mixed>}> $found
     * @param list<ServiceStep>                                                $steps
     *
     * @return non-empty-list<Span<ItemState>> stretches of one state, an item Ready until its first step
     */
    public static function of(array $found, ServiceItem $item, array $steps, DateTimeImmutable $ended): array
    {
        $id = $item->getId()->toRfc4122();
        $made = Iter\search($steps, static fn (ServiceStep $step): bool => Iter\contains($step->getMade()['items'], $id));
        $changes = null === $made ? [] : [['until' => $made->getAt(), 'state' => ItemState::Ready]];

        foreach ($found as ['at' => $until, 'was' => $was]) {
            /** @var array{state: string} $was */
            $changes[] = ['until' => $until, 'state' => ItemState::from($was['state'])];
        }

        $changes[] = ['until' => null, 'state' => $item->getState()];
        $spans = [];
        $from = null;
        $since = null;
        $was = $changes[0]['state'];

        foreach ($changes as ['until' => $until, 'state' => $state]) {
            if ($was !== $state) {
                $spans[] = new Span($since, $from, $was);
                $since = $from;
            }

            $was = $state;

            if (null === $until || $until > $ended) {
                break;
            }

            $from = $until;
        }

        return [...$spans, new Span($since, null, $was)];
    }
}
