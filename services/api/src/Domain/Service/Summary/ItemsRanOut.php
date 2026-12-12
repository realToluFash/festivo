<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Staff\RosterNames;
use App\Entity\MenuCourse;
use App\Entity\ServiceReplacement;
use App\Repository\ServiceReplacementRepository;
use App\Repository\UserRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * Each time an item was marked run out, in the order marked (sc-4029).
 *
 * @phpstan-type RanOutRow array{item: ?string, course: string, station: string, at: string, by: ?string, availableAt: ?string, availableBy: ?string, instead: list<array{with: ?string, count: int}>, chosen: int}
 */
final readonly class ItemsRanOut
{
    public function __construct(
        private ServiceReplacementRepository $serviceReplacementRepository,
        private UserRepository $userRepository,
        private RosterNames $rosterNames,
    ) {
    }

    /** @return list<RanOutRow> */
    public function of(Night $night): array
    {
        $nameOf = $this->rosterNames->of($night->event);
        $who = function (?string $id) use ($nameOf): ?string {
            $user = null === $id ? null : $this->userRepository->find(Uuid::fromString($id));

            return null === $user ? null : $nameOf($user);
        };
        $replacements = Vec\filter($this->serviceReplacementRepository->findOnEvent($night->event), static fn (ServiceReplacement $one): bool => $one->getAt() <= $night->ended);
        $rows = [];

        foreach ($night->items as $item) {
            $course = $item->getCourse();
            $marked = Vec\filter($item->getRunOuts(), static fn (array $one): bool => new DateTimeImmutable($one['at']) <= $night->ended);
            $theirs = Vec\filter($replacements, static fn (ServiceReplacement $one): bool => $one->getCourse() === $course && $one->getItemKey() === $item->getItemKey());

            foreach ($marked as $at => $one) {
                $from = new DateTimeImmutable($one['at']);
                $next = isset($marked[$at + 1]) ? new DateTimeImmutable($marked[$at + 1]['at']) : null;
                $changed = Vec\filter($theirs, static fn (ServiceReplacement $change): bool => $change->getAt() >= $from && (null === $next || $change->getAt() < $next));
                $again = null === $one['availableAt'] ? null : new DateTimeImmutable($one['availableAt']);
                $back = null !== $again && $again <= $night->ended;
                $known = $night->menu->item($course, $item->getItemKey());
                $rows[] = ['from' => $from, 'row' => [
                    'item' => $known['name'],
                    'course' => $course->getName(),
                    'station' => $known['station'],
                    'at' => $night->time($from),
                    'by' => $who($one['by']),
                    'availableAt' => $back ? $night->time($again) : null,
                    'availableBy' => $back ? $who($one['availableBy']) : null,
                    'instead' => self::instead($course, $changed, $night->menu),
                    'chosen' => Iter\count(Vec\filter($changed, static fn (ServiceReplacement $change): bool => $change->isByGuest())),
                ]];
            }
        }

        return Vec\map(Vec\sort_by($rows, static fn (array $one): DateTimeImmutable => $one['from']), static fn (array $one): array => $one['row']);
    }

    /**
     * @param list<ServiceReplacement> $changed
     *
     * @return list<array{with: ?string, count: int}> in the menu's order, without it last
     */
    private static function instead(MenuCourse $course, array $changed, MenuItems $menu): array
    {
        $groups = Vec\map(
            Vec\values(Dict\group_by($changed, static fn (ServiceReplacement $one): string => $one->getWithKey() ?? '')),
            static function (array $same) use ($course, $menu): array {
                $with = $same[0]->getWithKey();

                return [
                    'order' => null === $with ? \PHP_INT_MAX : $menu->item($course, $with)['menu'],
                    'row' => ['with' => null === $with ? null : $same[0]->getWithName() ?? $with, 'count' => Iter\count($same)],
                ];
            },
        );

        return Vec\map(Vec\sort_by($groups, static fn (array $one): int => $one['order']), static fn (array $one): array => $one['row']);
    }
}
