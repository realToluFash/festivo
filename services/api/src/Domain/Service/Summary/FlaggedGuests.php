<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Menu\Pick\MealAllergens;
use App\Domain\Service\ItemContains;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Enum\NeedKind;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/**
 * How many guests carried each flag, never an Other's words, which could name somebody (sc-4029).
 *
 * @phpstan-type FlagRow array{kind: 'allergen'|'diet', code: string, guests: int, served: int, ruledOut: ?int}
 */
final readonly class FlaggedGuests
{
    public function __construct(private GuestNeedsRecord $guestNeedsRecord, private ItemContains $itemContains)
    {
    }

    /** @return list<FlagRow> with nothing ruled out for a diet or an Other, which no menu is checked against (sc-59384) */
    public function of(Night $night): array
    {
        $due = Vec\unique(Vec\map($night->orders, static fn (PlateMoment $plate): string => $plate->guest));

        if ([] === $due) {
            return [];
        }

        $needs = $this->guestNeedsRecord->of(Vec\map($due, static fn (string $id): Guest => $night->here[$id]));
        $served = Dict\flip(Vec\unique(Vec\map(Vec\filter($night->orders, static fn (PlateMoment $plate): bool => $plate->isServed()), static fn (PlateMoment $plate): string => $plate->guest)));
        $ate = $this->ate($night);
        $rows = [];

        foreach ([NeedKind::Allergen, NeedKind::Diet] as $kind) {
            foreach ($kind->codes() as $code) {
                $theirs = Vec\filter($due, static fn (string $id): bool => self::has($needs[$id], $kind, $code));

                if ([] !== $theirs) {
                    $rows[] = [
                        'kind' => $kind->value,
                        'code' => $code,
                        'guests' => Iter\count($theirs),
                        'served' => Iter\count(Vec\filter($theirs, static fn (string $id): bool => isset($served[$id]))),
                        'ruledOut' => NeedKind::Diet === $kind || NeedKind::OTHER === $code ? null : Iter\count(Vec\filter(
                            $theirs,
                            static fn (string $id): bool => Iter\any($ate[$id] ?? [], self::rulesOut($code)),
                        )),
                    ];
                }
            }
        }

        return $rows;
    }

    /** @return Closure(?list<string>): bool */
    private static function rulesOut(string $code): Closure
    {
        return
            /** @param ?list<string> $contains */
            static fn (?array $contains): bool => [] !== MealAllergens::against($contains, [$code]);
    }

    /** @return array<string, list<?list<string>>> by guest, what each item they were served contains, null never stated */
    private function ate(Night $night): array
    {
        $contains = Dict\from_entries(Vec\map($night->menu->courses(), fn (MenuCourse $course): array => [$course->getId()->toRfc4122(), $this->itemContains->of($course)]));
        $ate = [];

        foreach ($night->replay->plates as $spans) {
            foreach ($spans as $span) {
                foreach ($span->was->isServed() ? $span->was->onThePlate() : [] as $key) {
                    $ate[$span->was->guest][] = $contains[$span->was->course][$key] ?? null;
                }
            }
        }

        return $ate;
    }

    private static function has(GuestNeeds $needs, NeedKind $kind, string $code): bool
    {
        return Iter\contains($needs->codesOf($kind), $code) || (NeedKind::OTHER === $code && null !== $needs->otherOf($kind));
    }
}
