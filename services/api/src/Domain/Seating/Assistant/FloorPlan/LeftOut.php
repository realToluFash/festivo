<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

/** A thing on the plan that is not proposed, and why. */
final readonly class LeftOut
{
    public const string OVERLAPS = 'assistant.left_out.room.overlaps';
    public const string OVERLAPS_ON_PLAN = 'assistant.left_out.room.overlaps_on_plan';
    public const string OUTSIDE = 'assistant.left_out.room.outside';
    public const string SHAPE = 'assistant.left_out.room.shape';
    public const string SEATS = 'assistant.left_out.room.seats';
    public const string SIDE = 'assistant.left_out.room.side';
    public const string LONG_NAME = 'assistant.left_out.room.long_name';
    public const string UNNAMED = 'assistant.left_out.room.unnamed';

    /** @param array<string, string> $parameters */
    public function __construct(
        private mixed $part,
        private string $reason,
        private array $parameters = [],
    ) {
    }

    /**
     * What the plan shows, for the line that says why it was left out.
     *
     * @param array<string, string>                                  $parameters
     * @param array{widthCm: int, lengthCm: int, rotation: int}|null $size
     */
    public static function seen(string $item, string $kind, string $label, int $seats, string $reason, array $parameters = [], ?array $size = null): self
    {
        return new self(['item' => $item, 'kind' => $kind, 'label' => $label, 'seats' => $seats, 'widthCm' => $size['widthCm'] ?? 0, 'lengthCm' => $size['lengthCm'] ?? 0], $reason, $parameters);
    }

    /** @return array{part: mixed, reason: string, parameters: array<string, string>} */
    public function written(): array
    {
        return ['part' => $this->part, 'reason' => $this->reason, 'parameters' => $this->parameters];
    }
}
