<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\MenuChoiceOption;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\MenuDishVariant;
use App\Locale\NameNormaliser;
use App\Repository\MenuChoiceOptionRepository;
use App\Repository\MenuDishRepository;
use App\Repository\MenuDishVariantRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** What each item of a course contains (sc-59384). A name from more than one place takes all of them together, so a check refuses more than it must, never less. */
final readonly class ItemContains
{
    public function __construct(
        private MenuDishRepository $menuDishRepository,
        private MenuDishVariantRepository $menuDishVariantRepository,
        private MenuChoiceOptionRepository $menuChoiceOptionRepository,
    ) {
    }

    /** @return array<string, ?list<string>> by item key; null is never stated */
    public function of(MenuCourse $course): array
    {
        $event = $course->getEvent();
        $dishes = Vec\filter($this->menuDishRepository->findOnEvent($event), static fn (MenuDish $dish): bool => $dish->getCourse()->getId()->equals($course->getId()));
        $variants = Dict\group_by($this->menuDishVariantRepository->findOnEvent($event), static fn (MenuDishVariant $variant): string => $variant->getDish()->getId()->toRfc4122());
        $options = Dict\group_by($this->menuChoiceOptionRepository->findOnEvent($event), static fn (MenuChoiceOption $option): string => $option->getChoice()->getId()->toRfc4122());
        /** @var list<array{string, ?list<string>}> $named each item name with what that place says it contains */
        $named = [];

        foreach ($dishes as $dish) {
            $own = $variants[$dish->getId()->toRfc4122()] ?? [];
            $dishContains = [] === $own ? $dish->getAllergens() : Vec\unique(Vec\flat_map($own, static fn (MenuDishVariant $one): array => $one->getAllergens()));
            $items = [] === $dish->getItems() ? [['kind' => 'fixed', 'name' => $dish->getName()]] : $dish->getItems();

            foreach ($items as $item) {
                $named = [...$named, ...match ($item['kind']) {
                    'fixed' => [[$item['name'], $dishContains]],
                    'variants' => Vec\map($own, static fn (MenuDishVariant $one): array => [$one->getName(), $one->getAllergens()]),
                    'choice' => Vec\map($options[$item['choiceId']] ?? [], static fn (MenuChoiceOption $one): array => [$one->getName(), $one->getAllergens()]),
                }];
            }
        }

        foreach ($course->getOwnItems() as $name) {
            $named[] = [$name, null];
        }

        /** @var array<string, ?list<string>> $contains */
        $contains = [];

        foreach ($named as [$name, $codes]) {
            $key = NameNormaliser::key($name);
            $was = Iter\contains_key($contains, $key) ? $contains[$key] : [];
            $contains[$key] = null === $was || null === $codes ? null : Vec\unique([...$was, ...$codes]);
        }

        return $contains;
    }
}
