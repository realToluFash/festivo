<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\ServingTable;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\PlateStage;
use App\Enum\ServicePhase;
use App\Repository\MenuCourseRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceRunRepository;
use Closure;
use Collator;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Psr\Clock\ClockInterface;

final readonly class HowItsGoing
{
    public function __construct(
        private ServiceRunRepository $serviceRunRepository,
        private MenuCourseRepository $menuCourseRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServingTables $servingTables,
        private CourseFigures $courseFigures,
        private RoomWaits $roomWaits,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> */
    public function of(Event $event): array
    {
        $now = $this->clock->now();
        $phase = ServicePhases::ofRun($event, $this->serviceRunRepository->findOneOf($event), $now);
        $figures = ServicePhase::On === $phase ? $this->courseFigures->of($event, $now) : null;

        if (null === $figures) {
            return ['phase' => $phase->value, 'course' => null, 'counts' => null, 'sections' => [], 'kitchen' => [], 'alerts' => [], 'earlier' => [], 'tables' => []];
        }

        $room = $this->roomWaits->of($event, true, $figures);
        $behind = Dict\from_entries(Vec\map($room['sections'], static fn (array $one): array => [$one['id'] ?? '', $one['behind']]));
        $trays = $figures['trays'];
        $plates = $figures['plates'];
        $accountOf = $figures['accountOf'];
        $nameOf = $figures['nameOf'];
        $tables = $this->servingTables->of($event);

        $sections = Vec\map($figures['sections'], static function (array $one) use ($behind, $trays, $plates, $accountOf, $nameOf): array {
            $id = $one['section']->getId()->toRfc4122();
            $people = Iter\count($one['people']);
            $left = $one['toServe'] + $one['onTray'];

            return [
                'id' => $id,
                'name' => $one['section']->getName(),
                'people' => $people,
                'due' => $one['due'],
                'served' => $one['served'],
                'toServe' => $one['toServe'],
                'behind' => $behind[$id] ?? false,
                'leftEach' => 0 === $people ? null : (int) Math\ceil($left / $people),
                'waiters' => Vec\map($one['people'], static function (StaffMember $person) use ($trays, $plates, $accountOf, $nameOf): array {
                    $account = $accountOf($person);
                    $theirs = null === $account ? [] : Vec\filter($trays, static fn (ServiceTray $tray): bool => $tray->getWaiter() === $account);

                    return [
                        'id' => $person->getId()->toRfc4122(),
                        'name' => $person->getFullName(),
                        'user' => $account?->getId()->toRfc4122(),
                        'trays' => Vec\map($theirs, static fn (ServiceTray $tray): array => self::tray($tray, $plates, $nameOf)),
                    ];
                }),
            ];
        });

        return [
            'phase' => $phase->value,
            'course' => ['id' => $figures['course']->getId()->toRfc4122(), 'name' => $figures['course']->getName()],
            'counts' => $figures['counts'],
            'sections' => self::ordered($sections),
            'kitchen' => Vec\map($figures['kitchen'], static fn (array $item): array => [
                'key' => $item['key'],
                'name' => $item['name'],
                'station' => $item['stop'],
                'people' => $item['people'],
                'state' => $item['state']->value,
                'readyIn' => $item['readyIn'],
                'waiting' => $item['waiting'],
                'heldUp' => $item['heldUpMinutes'],
                'course' => $item['course'],
                'runOut' => $item['runOut'],
            ]),
            'alerts' => $room['alerts'] ?? [],
            'earlier' => $this->earlier($event, $figures['course'], $plates, $now),
            'tables' => Vec\map($tables, static fn (ServingTable $table): array => ['key' => $table->key, 'kind' => $table->kind, 'name' => $table->name, 'seats' => $table->seats, 'section' => $table->section?->getId()->toRfc4122()]),
        ];
    }

    /**
     * @param list<array{name: string, people: int, toServe: int, leftEach: ?int, ...}> $sections
     *
     * @return list<array{name: string, people: int, toServe: int, leftEach: ?int, ...}>
     */
    public static function ordered(array $sections): array
    {
        $collator = new Collator('root');
        $collator->setAttribute(Collator::NUMERIC_COLLATION, Collator::ON);

        return Vec\sort($sections, static function (array $a, array $b) use ($collator): int {
            $first = static fn (array $one): int => 0 === $one['people'] && $one['toServe'] > 0 ? 0 : 1;

            return [$first($a), -($a['leftEach'] ?? 0)] <=> [$first($b), -($b['leftEach'] ?? 0)] ?: (int) $collator->compare($a['name'], $b['name']);
        });
    }

    /**
     * @param list<ServicePlate>    $plates
     * @param Closure(User): string $nameOf
     */
    private static function tray(ServiceTray $tray, array $plates, Closure $nameOf): array
    {
        $on = Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->getTray() === $tray);
        $open = Vec\filter($on, static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage());
        $pause = $tray->pausedSince();

        return [
            'id' => $tray->getId()->toRfc4122(),
            'table' => $tray->getTableKey(),
            'plates' => Iter\count($on),
            'expected' => Dict\from_entries(Vec\map($on, static fn (ServicePlate $plate): array => [$plate->getId()->toRfc4122(), $plate->getStage()->value])),
            'stage' => (Iter\first($open) ?? Iter\first($on))?->getStage()->value,
            'paused' => null !== $pause,
            'waiter' => TrayRead::person($tray->getWaiter(), $nameOf),
        ];
    }

    /**
     * @param list<ServicePlate> $plates
     *
     * @return list<array{course: array{id: string, name: string}, served: int, due: int, minutes: int}>
     */
    private function earlier(Event $event, MenuCourse $current, array $plates, DateTimeImmutable $now): array
    {
        $firstFired = $this->serviceFiringRepository->firstFiredOn($event);
        $before = Vec\filter($this->menuCourseRepository->findOnEvent($event), static fn (MenuCourse $course): bool => $course->getPosition() < $current->getPosition());
        $earlier = [];

        foreach ($before as $course) {
            $fired = $firstFired[$course->getId()->toRfc4122()] ?? null;

            if (null === $fired) {
                continue;
            }

            $orders = Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->isOrder() && $plate->getCourse()->getId()->equals($course->getId()) && $plate->getGuest()->hasArrived());
            $served = Vec\filter($orders, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage());
            $last = Iter\last(Vec\sort(Vec\map($served, static fn (ServicePlate $plate): DateTimeImmutable => new DateTimeImmutable($plate->getSteps()[Iter\count($plate->getSteps()) - 1]['at']))));
            $until = Iter\count($served) === Iter\count($orders) && null !== $last ? $last : $now;
            $earlier[] = [
                'course' => ['id' => $course->getId()->toRfc4122(), 'name' => $course->getName()],
                'served' => Iter\count($served),
                'due' => Iter\count($orders),
                'minutes' => (int) Math\max([0, (int) Math\floor(($until->getTimestamp() - $fired->getTimestamp()) / 60)]),
            ];
        }

        return $earlier;
    }
}
