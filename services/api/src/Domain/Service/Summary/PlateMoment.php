<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Entity\ServicePlate;
use App\Enum\HeldChoice;
use App\Enum\ItemMark;
use App\Enum\OwedReason;
use App\Enum\PlateStage;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Vec;

/**
 * A plate as it stood between two of its steps (sc-4029).
 *
 * @phpstan-import-type Item from ServicePlate
 * @phpstan-import-type Step from ServicePlate
 * @phpstan-import-type SentBack from ServicePlate
 * @phpstan-import-type Snapshot from ServicePlate
 */
final readonly class PlateMoment
{
    /**
     * @param list<Item>            $items
     * @param array<string, string> $marks
     * @param list<string>          $toFollow
     * @param list<Step>            $steps
     * @param list<SentBack>        $sentBack
     */
    private function __construct(
        public string $course,
        public string $guest,
        public string $table,
        public bool $isOrder,
        public PlateStage $stage,
        public array $items,
        public ?HeldChoice $choice,
        public bool $onTray,
        private array $marks,
        private array $toFollow,
        public array $steps,
        public ?OwedReason $owedReason,
        public DateTimeImmutable $madeAt,
        public array $sentBack,
    ) {
    }

    /** @param Snapshot $snapshot one taken before steps kept whose plate it was reads as null once that plate is gone */
    public static function of(array $snapshot, ?ServicePlate $plate): ?self
    {
        $course = $snapshot['course'] ?? $plate?->getCourse()->getId()->toRfc4122();
        $guest = $snapshot['guest'] ?? $plate?->getGuest()->getId()->toRfc4122();
        $table = $snapshot['table'] ?? $plate?->getTableKey();
        $isOrder = $snapshot['order'] ?? $plate?->isOrder();

        if (null === $course || null === $guest || null === $table || null === $isOrder) {
            return null;
        }

        return new self(
            $course,
            $guest,
            $table,
            $isOrder,
            PlateStage::from($snapshot['stage']),
            $snapshot['items'] ?? $plate?->getItems() ?? [],
            null === $snapshot['choice'] ? null : HeldChoice::from($snapshot['choice']),
            null !== $snapshot['tray'],
            $snapshot['marks'],
            $snapshot['toFollow'],
            $snapshot['steps'],
            null === $snapshot['owedReason'] ? null : OwedReason::from($snapshot['owedReason']),
            new DateTimeImmutable($snapshot['owedAt'] ?? $snapshot['steps'][0]['at']),
            $snapshot['sentBack'],
        );
    }

    public function isServed(): bool
    {
        return PlateStage::Served === $this->stage;
    }

    /** @return ?Step the last time it was ticked Served, while it still is */
    public function served(): ?array
    {
        return $this->isServed() ? Iter\last($this->steps) : null;
    }

    /** @return list<Step> every time somebody ticked it Served, one later sent back too */
    public function ticks(): array
    {
        return Vec\filter($this->steps, static fn (array $step): bool => PlateStage::Served->value === $step['stage']);
    }

    public function wait(): ?float
    {
        $served = $this->served();

        return null === $served ? null : Waits::between(new DateTimeImmutable($this->steps[0]['at']), new DateTimeImmutable($served['at']));
    }

    /** @return list<string> the keys that reached the guest: not those left To follow or marked Bring after, which come on a plate of their own */
    public function onThePlate(): array
    {
        return Vec\filter(
            Vec\map($this->items, static fn (array $item): string => $item['key']),
            fn (string $key): bool => !Iter\contains($this->toFollow, $key) && ItemMark::BringAfter->value !== ($this->marks[$key] ?? null),
        );
    }
}
