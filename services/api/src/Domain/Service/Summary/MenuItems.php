<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\OrderMaker;
use App\Entity\MenuCourse;
use Psl\Iter;
use Psl\Vec;

/** The event's menu with the station that dishes each item, the Pass for what no station does (sc-4029). */
final readonly class MenuItems
{
    /** @param array{stops: non-empty-list<array{id: string, name: string, ...}>, courses: list<array{course: MenuCourse, items: list<array{name: string, key: string, stop: string, ...}>, ...}>, ...} $stations */
    public function __construct(private array $stations)
    {
    }

    /** @return list<MenuCourse> */
    public function courses(): array
    {
        return Vec\map($this->stations['courses'], static fn (array $one): MenuCourse => $one['course']);
    }

    /** @return array{name: ?string, station: string, walk: int, menu: int} with no name for chef's choice, and the Pass last on the walk */
    public function item(MenuCourse $course, string $key): array
    {
        $items = Iter\search($this->stations['courses'], static fn (array $one): bool => $one['course'] === $course)['items'] ?? [];
        $menu = Iter\search(Vec\keys($items), static fn (int $at): bool => $items[$at]['key'] === $key);
        $stop = null === $menu ? $this->stations['stops'][0]['id'] : $items[$menu]['stop'];

        $stops = $this->stations['stops'];
        $at = Iter\search(Vec\keys($stops), static fn (int $one): bool => $stops[$one]['id'] === $stop) ?? 0;

        return [
            'name' => match (true) {
                OrderMaker::CHEFS_CHOICE === $key => null,
                null === $menu => $key,
                default => $items[$menu]['name'],
            },
            'station' => $stops[$at]['name'],
            'walk' => 0 === $at ? \PHP_INT_MAX : $at,
            'menu' => $menu ?? \PHP_INT_MAX,
        ];
    }
}
