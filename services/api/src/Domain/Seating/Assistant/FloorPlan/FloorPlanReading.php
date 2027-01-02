<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\Evaluation\RoomRead;
use App\AI\Interfaces\FloorPlanReadingInterface;
use App\AI\Model\Attachment;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\SeatingPlan;
use App\Enum\EventType;
use App\Enum\FeatureShape;
use App\Enum\TableShape;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** Lays an evaluation run's floor plan in an empty room that is never saved, by the product's own reader (sc-3996). */
final readonly class FloorPlanReading implements FloorPlanReadingInterface
{
    public function __construct(
        private RoomReader $roomReader,
    ) {
    }

    public function attachment(string $bytes): Attachment
    {
        return FloorPlanFile::attachment($bytes);
    }

    public function laid(array $args, int $widthCm, int $lengthCm): RoomRead
    {
        $starts = new DateTimeImmutable('2027-06-12 14:00');
        $event = new Event(new Organisation('Evaluation', 'GB', 'GBP', 'Europe/London', '', 'en'), 'Evaluation', EventType::Wedding, $starts, $starts->modify('+9 hours'), 'GBP');
        $plan = new SeatingPlan($event, null, $widthCm, $lengthCm, null);
        $list = static fn (string $name): array => Type\vec(Type\mixed())->coerce($args[$name] ?? []);
        $proposal = $this->roomReader->read($list('walls'), $list('tables'), $list('features'), $event, $plan, [], [], []);
        $parts = Type\vec(Type\shape([
            'item' => Type\string(),
            'kind' => Type\string(),
            'shape' => Type\string(),
            'widthCm' => Type\int(),
            'lengthCm' => Type\int(),
            'rotation' => Type\int(),
            'xCm' => Type\int(),
            'yCm' => Type\int(),
        ], true))->coerce($proposal->parts);
        $tables = [];
        $features = [];

        foreach ($parts as $part) {
            if (ReadItem::TABLE === $part['item']) {
                $tables[] = FloorBody::table(TableShape::from($part['kind']), $part['widthCm'], $part['lengthCm'], 0, $part['rotation'], $part['xCm'], $part['yCm']);
            } else {
                $features[] = FloorBody::feature(FeatureShape::from($part['shape']), $part['widthCm'], $part['lengthCm'], $part['rotation'], $part['xCm'], $part['yCm']);
            }
        }

        $overlaps = 0;

        foreach ($tables as $at => $table) {
            $overlaps += Iter\count(Vec\filter([...Vec\slice($tables, $at + 1), ...$features], $table->overlaps(...)));
        }

        $leftOut = [];

        foreach ($proposal->leftOut as $one) {
            $leftOut[$one['reason']] = ($leftOut[$one['reason']] ?? 0) + 1;
        }

        return new RoomRead(Iter\count($tables), Iter\count($features), $overlaps, $leftOut);
    }
}
