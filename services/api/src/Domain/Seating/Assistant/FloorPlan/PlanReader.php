<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\Tool\ProposalChecker;
use App\Domain\Seating\SeatingPlanEditor;
use App\Entity\Event;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Enum\FeatureShape;
use App\Enum\RoomFeatureKind;
use App\Enum\TableShape;
use App\Locale\NameNormaliser;
use App\Locale\VisibleText;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Turns what the model says is drawn into the room editor's own tables and features, or says which of the editor's rules it breaks. */
final readonly class PlanReader
{
    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    public function table(mixed $drawn, PlanScale $scale, Event $event): ReadItem|LeftOut
    {
        $shaped = Type\shape([
            'shape' => Type\string(),
            'x' => Type\num(),
            'y' => Type\num(),
            'width' => Type\num(),
            'height' => Type\num(),
            'rotation' => Type\optional(Type\num()),
            'label' => Type\optional(Type\string()),
            'seatsWritten' => Type\optional(Type\int()),
            'chairsDrawn' => Type\optional(Type\int()),
        ], true);

        if (!$shaped->matches($drawn)) {
            return new LeftOut($drawn, ProposalChecker::INCOMPLETE);
        }

        $label = NameNormaliser::name($drawn['label'] ?? '');
        $shape = 'square' === $drawn['shape'] || 'oval' === $drawn['shape'] ? TableShape::Rectangular : TableShape::tryFrom($drawn['shape']);

        $counted = Iter\first(Vec\filter([$drawn['seatsWritten'] ?? 0, $drawn['chairsDrawn'] ?? 0], static fn (int $count): bool => $count > 0));

        if (null === $shape) {
            return LeftOut::seen(ReadItem::TABLE, '', $label, $counted ?? 0, LeftOut::SHAPE);
        }

        $seats = $counted ?? $shape->defaults()['seats'];

        if ($seats > SeatingTable::SEATS_MAXIMUM) {
            return LeftOut::seen(ReadItem::TABLE, $shape->value, $label, $seats, LeftOut::SEATS, ['{n}' => (string) $seats]);
        }

        $size = $shape->isRound()
            ? $scale->diameter((float) $drawn['width'], (float) $drawn['height'])
            : $scale->tableSize((float) $drawn['width'], (float) $drawn['height'], (float) ($drawn['rotation'] ?? 0));
        $broken = Iter\first(Vec\filter([$size['widthCm'], $size['lengthCm']], static fn (int $side): bool => $side < SeatingTable::SIZE_MINIMUM_CM || $side > SeatingTable::SIZE_MAXIMUM_CM));

        if (null !== $broken) {
            $system = SeatingPlanEditor::systemOf($event);
            $locale = $this->translator->getLocale();
            [$smallest, $largest] = $system->writtenWithin(SeatingTable::SIZE_MINIMUM_CM, SeatingTable::SIZE_MAXIMUM_CM, $locale);

            return LeftOut::seen(ReadItem::TABLE, $shape->value, $label, $seats, LeftOut::SIDE, ['{side}' => $system->writtenTableSide($broken, $locale), '{min}' => $smallest, '{max}' => $largest], $size);
        }

        [$x, $y] = $scale->centre((float) $drawn['x'], (float) $drawn['y']);

        return new ReadItem(
            ReadItem::TABLE,
            $shape->value,
            '',
            $label,
            $seats,
            $size,
            FloorBody::table($shape, $size['widthCm'], $size['lengthCm'], 0, $size['rotation'], $x, $y),
            FloorBody::feature(FeatureShape::Rectangle, $size['widthCm'], $size['lengthCm'], $size['rotation'], $x, $y),
        );
    }

    public function feature(mixed $drawn, PlanScale $scale, SeatingPlan $plan): ReadItem|LeftOut
    {
        $shaped = Type\shape([
            'kind' => Type\string(),
            'shape' => Type\optional(Type\string()),
            'x' => Type\num(),
            'y' => Type\num(),
            'width' => Type\num(),
            'height' => Type\num(),
            'rotation' => Type\optional(Type\num()),
            'name' => Type\optional(Type\string()),
        ], true);
        $kind = $shaped->matches($drawn) ? RoomFeatureKind::tryFrom($drawn['kind']) : null;

        if (null === $kind || !$shaped->matches($drawn)) {
            return new LeftOut($drawn, ProposalChecker::INCOMPLETE);
        }

        $name = NameNormaliser::name($drawn['name'] ?? '');

        if ($kind->isNamedByHost() && '' === $name) {
            return LeftOut::seen(ReadItem::FEATURE, $kind->value, '', 0, LeftOut::UNNAMED);
        }

        if (VisibleText::tooLong($name, SeatingFeature::NAME_MAXIMUM)) {
            if ($kind->isNamedByHost()) {
                return LeftOut::seen(ReadItem::FEATURE, $kind->value, $name, 0, LeftOut::LONG_NAME);
            }

            $name = '';
        }

        $shape = FeatureShape::tryFrom($drawn['shape'] ?? '') ?? $kind->defaults()['shape'];
        $size = $scale->featureSize((float) $drawn['width'], (float) $drawn['height'], (float) ($drawn['rotation'] ?? 0));
        $size['widthCm'] = Math\minva(Math\maxva($size['widthCm'], SeatingFeature::SIZE_MINIMUM_CM), $plan->getWidthCm());
        $size['lengthCm'] = Math\minva(Math\maxva($size['lengthCm'], SeatingFeature::SIZE_MINIMUM_CM), $plan->getLengthCm());
        $body = FloorBody::feature($shape, $size['widthCm'], $size['lengthCm'], $size['rotation'], ...$scale->centre((float) $drawn['x'], (float) $drawn['y']));

        return new ReadItem(ReadItem::FEATURE, $kind->value, $shape->value, $name, 0, $size, $body, $body);
    }
}
