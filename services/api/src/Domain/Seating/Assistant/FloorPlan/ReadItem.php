<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Entity\Event;
use App\Enum\RoomFeatureKind;

/** A table or feature read off the plan that keeps the room editor's rules, at its place in the room. */
final readonly class ReadItem
{
    public const string TABLE = 'table';
    public const string FEATURE = 'feature';

    /**
     * @param self::TABLE|self::FEATURE                         $item
     * @param string                                            $kind  a TableShape's or a RoomFeatureKind's value
     * @param string                                            $shape a feature's FeatureShape, empty for a table
     * @param string                                            $label what the plan writes, empty when nothing
     * @param array{widthCm: int, lengthCm: int, rotation: int} $size
     * @param FloorBody                                         $top   the thing without its chairs, which must stand inside the walls
     */
    public function __construct(
        public string $item,
        public string $kind,
        public string $shape,
        public string $label,
        public int $seats,
        private array $size,
        public FloorBody $body,
        public FloorBody $top,
    ) {
    }

    public function isDoor(): bool
    {
        return RoomFeatureKind::Exit->value === $this->kind;
    }

    public function movedTo(FloorBody $body): self
    {
        return new self($this->item, $this->kind, $this->shape, $this->label, $this->seats, $this->size, $body, $this->top);
    }

    /** @param array<string, string> $parameters */
    public function leftOut(string $reason, array $parameters = []): LeftOut
    {
        return LeftOut::seen($this->item, $this->kind, $this->label, $this->seats, $reason, $parameters, $this->size);
    }

    /** @return array<string, mixed> `planLabel` is empty unless the plan's own label was replaced */
    public function part(Event $event, int $place, string $name): array
    {
        return [
            'eventId' => $event->getId()->toRfc4122(),
            'key' => 'p' . $place,
            'item' => $this->item,
            'kind' => $this->kind,
            'shape' => $this->shape,
            'name' => $name,
            'planLabel' => $name === $this->label ? '' : $this->label,
            'seats' => $this->seats,
            ...$this->size,
            'xCm' => (int) $this->body->x,
            'yCm' => (int) $this->body->y,
        ];
    }
}
