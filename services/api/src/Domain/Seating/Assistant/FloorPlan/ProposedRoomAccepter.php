<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Audit\Auditor;
use App\Domain\Seating\RoomFeatureEditor;
use App\Domain\Seating\SeatingPlanEditor;
use App\Domain\Seating\SeatingRules;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use App\Enum\TableShape;
use App\Http\Exception\ApiException;
use App\Locale\NameNormaliser;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingTableRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Symfony\Component\Uid\UuidV7;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Adds what a person accepted from a floor plan, as adding each by hand does, and takes exactly that back on Undo (sc-3996). What no longer fits the room is refused alone. */
final readonly class ProposedRoomAccepter
{
    public function __construct(
        private SeatingPlanEditor $seatingPlanEditor,
        private SeatingRules $seatingRules,
        private RoomFloor $roomFloor,
        private SeatingTableRepository $seatingTableRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
    ) {
    }

    /** @param list<ProposedItem> $items */
    public function accept(Event $event, SeatingPlan $plan, User $by, array $items, DateTimeImmutable $proposedAt): RoomAccepted
    {
        $accepted = $this->seatingPlanEditor->locked($plan, function () use ($event, $plan, $by, $items, $proposedAt): RoomAccepted {
            $present = $this->roomFloor->present($plan);
            $tables = $this->seatingTableRepository->findInPlan($plan);
            $added = [];
            $refused = [];

            foreach ($items as $one) {
                [$body, $make] = $one->isTable ? $this->table($event, $plan, $by, $one) : $this->feature($event, $plan, $by, $one);
                $why = $this->refusal($body, $one, $plan, $present, $tables, $proposedAt);

                if (null !== $why) {
                    $refused[$one->key] = $why;

                    continue;
                }

                $item = $make();
                $this->entityManager->persist($item);
                $this->recordAdded($item, $by);
                $added[$one->key] = $item;

                if ($item instanceof SeatingTable) {
                    $tables[] = $item;
                    $present[] = new PresentItem($item, $body, $item->getName());
                }
            }

            return new RoomAccepted($added, $refused);
        });

        if ([] !== $accepted->added) {
            $this->seatingPlanEditor->published($event, $plan, false);
        }

        return $accepted;
    }

    /** Exactly what one Accept added, or nothing: refused once any of it was changed, taken away or sat at since.
     * @param list<array{kind: 'table'|'feature', id: string, version: int}> $items */
    public function undo(Event $event, SeatingPlan $plan, User $by, array $items): void
    {
        $this->seatingPlanEditor->locked($plan, function () use ($plan, $by, $items): void {
            $there = [...$this->seatingTableRepository->findInPlan($plan), ...$this->seatingFeatureRepository->findInPlan($plan)];

            foreach ($items as $one) {
                $item = Iter\search($there, static fn (SeatingTable|SeatingFeature $item): bool => $item->getId()->toRfc4122() === $one['id'] && $item instanceof SeatingTable === ('table' === $one['kind']));

                if (null === $item || $item->getVersion() !== $one['version'] || ($item instanceof SeatingTable && [] !== $this->seatAssignmentRepository->findAt($item->getId()))) {
                    throw new ApiException(ErrorCode::SeatingUndoStale, 'seating.undo_stale');
                }

                $item instanceof SeatingTable
                    ? $this->auditor->record(SeatingPlanEditor::TABLE_DELETED, 'SeatingTable', $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff(SeatingPlanEditor::tableRecorded($item), []))
                    : $this->auditor->record(RoomFeatureEditor::DELETED, 'SeatingFeature', $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff(SeatingPlanEditor::featureRecorded($item), []));
                $this->entityManager->remove($item);
            }
        });

        $this->seatingPlanEditor->published($event, $plan, false);
    }

    private function recordAdded(SeatingTable|SeatingFeature $item, User $by): void
    {
        [$action, $type, $recorded] = $item instanceof SeatingTable
            ? [SeatingPlanEditor::TABLE_ADDED, 'SeatingTable', SeatingPlanEditor::tableRecorded($item)]
            : [RoomFeatureEditor::ADDED, 'SeatingFeature', SeatingPlanEditor::featureRecorded($item)];
        $this->auditor->record($action, $type, $item->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff([], $recorded));
    }

    /** @param list<PresentItem> $present
     * @param list<SeatingTable> $tables */
    private function refusal(FloorBody $body, ProposedItem $one, SeatingPlan $plan, array $present, array $tables, DateTimeImmutable $proposedAt): ?string
    {
        $tooBig = !$one->isTable && ($one->widthCm > $plan->getWidthCm() || $one->lengthCm > $plan->getLengthCm());

        if ($tooBig || !RoomFloor::stands($body, $plan)) {
            return $this->translator->trans('seating.proposed_outside');
        }

        $under = $this->roomFloor->under($body, $present);

        if (null !== $under) {
            $id = $under->item->getId();
            $since = $id instanceof UuidV7 && $id->getDateTime() > $proposedAt ? 'seating.proposed_overlaps_added' : 'seating.proposed_overlaps_changed';

            return $this->translator->trans($since, ['{name}' => $under->name]);
        }

        $key = NameNormaliser::key($one->name);
        $holder = $one->isTable ? Iter\search($tables, static fn (SeatingTable $table): bool => $table->getNameKey() === $key) : null;

        return null === $holder ? null : $this->translator->trans('validation.seating_table_name_taken', ['{name}' => $holder->getName()]);
    }

    /** @return array{FloorBody, callable(): SeatingTable} */
    private function table(Event $event, SeatingPlan $plan, User $by, ProposedItem $one): array
    {
        $shape = TableShape::tryFrom($one->kind) ?? throw self::unknown();
        $named = $this->seatingRules->tableName($one->name, []);
        $this->seatingRules->tableLayout($shape, $one->seats, $one->widthCm, $one->lengthCm, 0, $one->rotation, [], SeatingPlanEditor::systemOf($event));

        return [
            FloorBody::table($shape, $one->widthCm, $one->lengthCm, 0, $one->rotation, $one->xCm, $one->yCm),
            static function () use ($plan, $by, $one, $shape, $named): SeatingTable {
                $table = new SeatingTable($plan, $named['name'], $named['nameKey'], $shape, $one->xCm, $one->yCm, $by);
                $table->lay($shape, $one->seats, $one->widthCm, $one->lengthCm, 0, $one->rotation, []);

                return $table;
            },
        ];
    }

    /** @return array{FloorBody, callable(): SeatingFeature} */
    private function feature(Event $event, SeatingPlan $plan, User $by, ProposedItem $one): array
    {
        $kind = RoomFeatureKind::tryFrom($one->kind) ?? throw self::unknown();
        $shape = FeatureShape::tryFrom($one->shape) ?? throw self::unknown();
        $name = $this->seatingRules->featureName($kind, $one->name);
        $this->seatingRules->featureLayout($one->widthCm, $one->lengthCm, $one->rotation, SeatingPlan::SIDE_MAXIMUM_CM, SeatingPlan::SIDE_MAXIMUM_CM, SeatingPlanEditor::systemOf($event));

        return [
            FloorBody::feature($shape, $one->widthCm, $one->lengthCm, $one->rotation, $one->xCm, $one->yCm),
            static function () use ($plan, $by, $one, $kind, $shape, $name): SeatingFeature {
                $feature = new SeatingFeature($plan, $kind, $name, $shape, $one->widthCm, $one->lengthCm, $one->xCm, $one->yCm, $by);
                $feature->setRotation($one->rotation);

                return $feature;
            },
        ];
    }

    private static function unknown(): ApiException
    {
        return ApiException::validation([['propertyPath' => 'items', 'message' => 'validation.invalid_shape', 'code' => 'invalid_shape']]);
    }
}
