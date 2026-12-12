<?php

declare(strict_types=1);

namespace App\Domain\Seating\Model;

use Psl\Type;

/**
 * A plan's room without anyone in it: what Duplicate event copies (sc-3593) and a layout keeps (sc-4718). A section is referred to by its place in `sections`.
 *
 * @phpstan-type RoomSection array{name: string, colour: string}
 * @phpstan-type RoomTable array{name: string, section: ?int, shape: string, seats: int, widthCm: int, lengthCm: int, endSeats: int, rotation: int, xCm: int, yCm: int, unusableSeats: list<int>, wheelchairSpaces: list<int>}
 * @phpstan-type RoomRow array{label: string, section: ?int, seats: int, spacingCm: int, rotation: int, xCm: int, yCm: int, unusableSeats: list<int>}
 * @phpstan-type RoomSeat array{name: string, section: ?int, xCm: int, yCm: int, unusable: bool}
 * @phpstan-type RoomFeature array{kind: string, name: ?string, shape: string, widthCm: int, lengthCm: int, rotation: int, xCm: int, yCm: int}
 * @phpstan-type RoomArray array{roomName: ?string, widthCm: int, lengthCm: int, sections: list<RoomSection>, tables: list<RoomTable>, rows: list<RoomRow>, singleSeats: list<RoomSeat>, features: list<RoomFeature>}
 */
final readonly class Room
{
    /**
     * @param list<RoomSection> $sections
     * @param list<RoomTable>   $tables
     * @param list<RoomRow>     $rows
     * @param list<RoomSeat>    $singleSeats
     * @param list<RoomFeature> $features
     */
    public function __construct(
        public ?string $roomName,
        public int $widthCm,
        public int $lengthCm,
        public array $sections,
        public array $tables,
        public array $rows,
        public array $singleSeats,
        public array $features,
    ) {
    }

    public static function fromArray(mixed $stored): self
    {
        $room = self::shape()->coerce($stored);

        return new self($room['roomName'], $room['widthCm'], $room['lengthCm'], $room['sections'], $room['tables'], $room['rows'], $room['singleSeats'], $room['features']);
    }

    /** @return RoomArray */
    public function toArray(): array
    {
        return [
            'roomName' => $this->roomName,
            'widthCm' => $this->widthCm,
            'lengthCm' => $this->lengthCm,
            'sections' => $this->sections,
            'tables' => $this->tables,
            'rows' => $this->rows,
            'singleSeats' => $this->singleSeats,
            'features' => $this->features,
        ];
    }

    /** @return Type\TypeInterface<RoomArray> */
    private static function shape(): Type\TypeInterface
    {
        $section = Type\nullable(Type\int());
        $seats = Type\vec(Type\int());

        return Type\shape([
            'roomName' => Type\nullable(Type\string()),
            'widthCm' => Type\int(),
            'lengthCm' => Type\int(),
            'sections' => Type\vec(Type\shape([
                'name' => Type\string(),
                'colour' => Type\string(),
            ])),
            'tables' => Type\vec(Type\shape([
                'name' => Type\string(),
                'section' => $section,
                'shape' => Type\string(),
                'seats' => Type\int(),
                'widthCm' => Type\int(),
                'lengthCm' => Type\int(),
                'endSeats' => Type\int(),
                'rotation' => Type\int(),
                'xCm' => Type\int(),
                'yCm' => Type\int(),
                'unusableSeats' => $seats,
                'wheelchairSpaces' => $seats,
            ])),
            'rows' => Type\vec(Type\shape([
                'label' => Type\string(),
                'section' => $section,
                'seats' => Type\int(),
                'spacingCm' => Type\int(),
                'rotation' => Type\int(),
                'xCm' => Type\int(),
                'yCm' => Type\int(),
                'unusableSeats' => $seats,
            ])),
            'singleSeats' => Type\vec(Type\shape([
                'name' => Type\string(),
                'section' => $section,
                'xCm' => Type\int(),
                'yCm' => Type\int(),
                'unusable' => Type\bool(),
            ])),
            'features' => Type\vec(Type\shape([
                'kind' => Type\string(),
                'name' => Type\nullable(Type\string()),
                'shape' => Type\string(),
                'widthCm' => Type\int(),
                'lengthCm' => Type\int(),
                'rotation' => Type\int(),
                'xCm' => Type\int(),
                'yCm' => Type\int(),
            ])),
        ]);
    }
}
