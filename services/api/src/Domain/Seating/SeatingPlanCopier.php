<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Domain\Seating\Model\Room;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use App\Enum\SectionColour;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\SeatingTableRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Vec;

/** A plan's room read out with nobody in it, and a plan built from one: Duplicate event (sc-3593) and a layout (sc-4718) copy the same things. The caller flushes. */
final readonly class SeatingPlanCopier
{
    public function __construct(
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatingRowRepository $seatingRowRepository,
        private SeatingSeatRepository $seatingSeatRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function copy(Event $original, Event $copy, User $by): void
    {
        $plan = $this->seatingPlanRepository->findOneForEvent($original);

        if (null !== $plan) {
            $this->build($copy, $this->read($plan), $by);
        }
    }

    public function read(SeatingPlan $plan): Room
    {
        $sections = $this->seatingSectionRepository->findInPlan($plan);
        $places = Dict\flip(Vec\map($sections, static fn (SeatingSection $section): string => $section->getId()->toRfc4122()));
        $in = static fn (?SeatingSection $section): ?int => null === $section ? null : $places[$section->getId()->toRfc4122()] ?? null;

        return new Room(
            $plan->getRoomName(),
            $plan->getWidthCm(),
            $plan->getLengthCm(),
            Vec\map($sections, static fn (SeatingSection $section): array => ['name' => $section->getName(), 'colour' => $section->getColour()->value]),
            Vec\map($this->seatingTableRepository->findInPlan($plan), static fn (SeatingTable $table): array => [
                'name' => $table->getName(),
                'section' => $in($table->getSection()),
                'shape' => $table->getShape()->value,
                'seats' => $table->getSeats(),
                'widthCm' => $table->getWidthCm(),
                'lengthCm' => $table->getLengthCm(),
                'endSeats' => $table->getEndSeats(),
                'rotation' => $table->getRotation(),
                'xCm' => $table->getXCm(),
                'yCm' => $table->getYCm(),
                'unusableSeats' => $table->getUnusableSeats(),
                'wheelchairSpaces' => $table->getWheelchairSpaces(),
            ]),
            Vec\map($this->seatingRowRepository->findInPlan($plan), static fn (SeatingRow $row): array => [
                'label' => $row->getLabel(),
                'section' => $in($row->getSection()),
                'seats' => $row->getSeats(),
                'spacingCm' => $row->getSpacingCm(),
                'rotation' => $row->getRotation(),
                'xCm' => $row->getXCm(),
                'yCm' => $row->getYCm(),
                'unusableSeats' => $row->getUnusableSeats(),
            ]),
            Vec\map($this->seatingSeatRepository->findInPlan($plan), static fn (SeatingSeat $seat): array => [
                'name' => $seat->getName(),
                'section' => $in($seat->getSection()),
                'xCm' => $seat->getXCm(),
                'yCm' => $seat->getYCm(),
                'unusable' => $seat->isUnusable(),
            ]),
            Vec\map($this->seatingFeatureRepository->findInPlan($plan), static fn (SeatingFeature $feature): array => [
                'kind' => $feature->getKind()->value,
                'name' => $feature->getName(),
                'shape' => $feature->getShape()->value,
                'widthCm' => $feature->getWidthCm(),
                'lengthCm' => $feature->getLengthCm(),
                'rotation' => $feature->getRotation(),
                'xCm' => $feature->getXCm(),
                'yCm' => $feature->getYCm(),
            ]),
        );
    }

    public function build(Event $event, Room $room, User $by): SeatingPlan
    {
        $plan = new SeatingPlan($event, $room->roomName, $room->widthCm, $room->lengthCm, $by);
        $this->entityManager->persist($plan);

        $sections = Vec\map($room->sections, function (array $section) use ($plan, $by): SeatingSection {
            $built = new SeatingSection($plan, $section['name'], NameNormaliser::key($section['name']), SectionColour::from($section['colour']), $by);
            $this->entityManager->persist($built);

            return $built;
        });
        $in = static fn (?int $section): ?SeatingSection => null === $section ? null : $sections[$section] ?? null;

        foreach ($room->tables as $table) {
            $built = new SeatingTable($plan, $table['name'], NameNormaliser::key($table['name']), TableShape::from($table['shape']), $table['xCm'], $table['yCm'], $by);
            $built->lay(TableShape::from($table['shape']), $table['seats'], $table['widthCm'], $table['lengthCm'], $table['endSeats'], $table['rotation'], $table['unusableSeats']);
            $built->setWheelchairSpaces($table['wheelchairSpaces']);
            $built->setSection($in($table['section']));
            $this->entityManager->persist($built);
        }

        foreach ($room->rows as $row) {
            $built = new SeatingRow($plan, $row['label'], NameNormaliser::key($row['label']), $row['xCm'], $row['yCm'], $by);
            $built->lay($row['seats'], $row['spacingCm'], $row['rotation'], $row['unusableSeats']);
            $built->setSection($in($row['section']));
            $this->entityManager->persist($built);
        }

        foreach ($room->singleSeats as $seat) {
            $built = new SeatingSeat($plan, $seat['name'], NameNormaliser::key($seat['name']), $seat['xCm'], $seat['yCm'], $by);
            $built->setUnusable($seat['unusable']);
            $built->setSection($in($seat['section']));
            $this->entityManager->persist($built);
        }

        foreach ($room->features as $feature) {
            $built = new SeatingFeature($plan, RoomFeatureKind::from($feature['kind']), $feature['name'], FeatureShape::from($feature['shape']), $feature['widthCm'], $feature['lengthCm'], $feature['xCm'], $feature['yCm'], $by);
            $built->setRotation($feature['rotation']);
            $this->entityManager->persist($built);
        }

        return $plan;
    }
}
