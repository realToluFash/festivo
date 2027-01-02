<?php

declare(strict_types=1);

namespace App\Enum;

/** What stands in a room and holds nobody (sc-4010): never a place to seat a guest, never in the room's counts. */
enum RoomFeatureKind: string
{
    case Stage = 'stage';
    case DanceFloor = 'dance_floor';
    case Bar = 'bar';
    case Exit = 'exit';
    case Pillar = 'pillar';
    case Area = 'area';

    /** @return array{shape: FeatureShape, widthCm: int, lengthCm: int} the size it is added at */
    public function defaults(): array
    {
        return match ($this) {
            self::Stage => ['shape' => FeatureShape::Rectangle, 'widthCm' => 600, 'lengthCm' => 300],
            self::DanceFloor => ['shape' => FeatureShape::Rectangle, 'widthCm' => 500, 'lengthCm' => 500],
            self::Bar => ['shape' => FeatureShape::Rectangle, 'widthCm' => 300, 'lengthCm' => 80],
            self::Exit => ['shape' => FeatureShape::Rectangle, 'widthCm' => 160, 'lengthCm' => 30],
            self::Pillar => ['shape' => FeatureShape::Oval, 'widthCm' => 50, 'lengthCm' => 50],
            self::Area => ['shape' => FeatureShape::Rectangle, 'widthCm' => 150, 'lengthCm' => 150],
        };
    }

    /** An area is known only by the name the host gives it. */
    public function isNamedByHost(): bool
    {
        return self::Area === $this;
    }

    /** The key for "The Stage", the words a refusal names it by when it has no name of its own. */
    public function theKey(): string
    {
        return 'seating.the_feature.' . $this->value;
    }
}
