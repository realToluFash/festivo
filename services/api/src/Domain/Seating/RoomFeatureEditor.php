<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Audit\Auditor;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use App\Http\EntityTag;
use App\Http\Exception\ApiException;
use App\Repository\SeatingFeatureRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** The stage, dance floor, bar, exits, pillars and named areas (sc-4010), changed under the plan's lock and published as the plan's furniture is. */
final readonly class RoomFeatureEditor
{
    public const string ADDED = 'seating.feature_added';

    public const string CHANGED = 'seating.feature_changed';

    public const string DELETED = 'seating.feature_deleted';

    public function __construct(
        private SeatingPlanEditor $seatingPlanEditor,
        private SeatingRules $seatingRules,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
    ) {
    }

    /** At its kind's size, no larger than the room, where FeatureGeometry::landing puts it. */
    public function addFeature(Event $event, SeatingPlan $plan, User $by, RoomFeatureKind $kind, ?string $name): FeatureLanding
    {
        $named = $this->seatingRules->featureName($kind, $name);

        $landing = $this->seatingPlanEditor->locked($plan, function () use ($plan, $by, $kind, $named): FeatureLanding {
            $defaults = $kind->defaults();
            $widthCm = Math\minva($defaults['widthCm'], $plan->getWidthCm());
            $lengthCm = Math\minva($defaults['lengthCm'], $plan->getLengthCm());
            $taken = [
                ...Vec\map($this->seatingPlanEditor->furniture($plan), static fn (SeatingTable|SeatingRow|SeatingSeat $item): array => FloorGeometry::bounds($item)),
                ...Vec\map($this->seatingFeatureRepository->findInPlan($plan), FeatureGeometry::boxOf(...)),
            ];
            $spot = FeatureGeometry::landing($defaults['shape'], $widthCm, $lengthCm, $plan->getWidthCm(), $plan->getLengthCm(), $taken);
            $feature = new SeatingFeature($plan, $kind, $named, $defaults['shape'], $widthCm, $lengthCm, $spot['xCm'], $spot['yCm'], $by);
            $this->entityManager->persist($feature);
            $this->auditor->record(self::ADDED, 'SeatingFeature', $feature->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff([], SeatingPlanEditor::featureRecorded($feature)));

            return new FeatureLanding($feature, $spot['atCentre']);
        });

        $this->seatingPlanEditor->published($event, $plan, false);

        return $landing;
    }

    /**
     * Refusals beside each field; a shape that would leave the room, turned, is refused on `rotation`.
     *
     * @param array{name?: ?string, shape?: FeatureShape, widthCm?: int, lengthCm?: int, rotation?: int} $fields a field left out keeps its value
     */
    public function change(Event $event, SeatingFeature $feature, ?string $ifMatch, User $by, array $fields): SeatingFeature
    {
        $ifMatch = SeatingPlanEditor::versionRequired($ifMatch);
        $plan = $feature->getPlan();

        $this->seatingPlanEditor->locked($plan, function () use ($event, $feature, $plan, $ifMatch, $by, $fields): void {
            $this->entityManager->refresh($feature);
            $this->unchangedSince($feature, $ifMatch);
            $before = SeatingPlanEditor::featureRecorded($feature);
            $violations = [];
            $name = $feature->getName();

            if (Iter\contains_key($fields, 'name')) {
                try {
                    $name = $this->seatingRules->featureName($feature->getKind(), $fields['name']);
                } catch (ApiException $refused) {
                    $violations = $refused->violations;
                }
            }

            $shape = $fields['shape'] ?? $feature->getShape();
            $widthCm = $fields['widthCm'] ?? $feature->getWidthCm();
            $lengthCm = $fields['lengthCm'] ?? $feature->getLengthCm();
            $rotation = $fields['rotation'] ?? $feature->getRotation();

            try {
                $this->seatingRules->featureLayout($widthCm, $lengthCm, $rotation, $plan, SeatingPlanEditor::systemOf($event));
            } catch (ApiException $refused) {
                $violations = [...$violations, ...$refused->violations];
            }

            if ([] !== $violations) {
                throw ApiException::validation($violations);
            }

            if (!FeatureGeometry::inside(FeatureGeometry::box($shape, $widthCm, $lengthCm, $rotation, $feature->getXCm(), $feature->getYCm()), $plan->getWidthCm(), $plan->getLengthCm())) {
                throw ApiException::validation([$this->seatingRules->arrangeViolation('rotation', 'validation.seating_feature_outside_room', ['{name}' => $this->seatingRules->featureCalled($feature), '{kind}' => $feature->getKind()->value])]);
            }

            $feature->setName($name);
            $feature->setShape($shape);
            $feature->setWidthCm($widthCm);
            $feature->setLengthCm($lengthCm);
            $feature->setRotation($rotation);
            $changes = Auditor::diff($before, SeatingPlanEditor::featureRecorded($feature));

            if ([] !== $changes) {
                $feature->setChangedBy($by);
                $this->auditor->record(self::CHANGED, 'SeatingFeature', $feature->getId(), Actor::User, $by->getId(), $by->getName(), $changes);
            }
        });

        $this->seatingPlanEditor->published($event, $plan, false);

        return $feature;
    }

    /** Nobody sits at a feature, so nobody is unseated. */
    public function delete(Event $event, SeatingFeature $feature, ?string $ifMatch, User $by): void
    {
        $ifMatch = SeatingPlanEditor::versionRequired($ifMatch);
        $plan = $feature->getPlan();

        $this->seatingPlanEditor->locked($plan, function () use ($feature, $ifMatch, $by): void {
            $this->entityManager->refresh($feature);
            $this->unchangedSince($feature, $ifMatch);
            $this->auditor->record(self::DELETED, 'SeatingFeature', $feature->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff(SeatingPlanEditor::featureRecorded($feature), []));
            $this->entityManager->remove($feature);
        });

        $this->seatingPlanEditor->published($event, $plan, false);
    }

    private function unchangedSince(SeatingFeature $feature, string $ifMatch): void
    {
        if (!EntityTag::matches($ifMatch, EntityTag::of($feature->getVersion()))) {
            throw SeatingPlanEditor::changedSince($feature->getChangedBy());
        }
    }
}
