<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\PlateStage;
use App\Repository\ServiceTrayRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\UserRepository;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

final readonly class TrayRead
{
    public function __construct(
        private ServiceTrayRepository $serviceTrayRepository,
        private UserRepository $userRepository,
        private StaffMemberRepository $staffMemberRepository,
    ) {
    }

    /**
     * @param list<array{course: MenuCourse, items: list<array{name: string, key: string, stop: string}>}> $courses
     *
     * @return array<string, string> the stop id by course id and item key
     */
    public static function stopsByItem(array $courses, string $passId): array
    {
        $stopOf = [];

        foreach ($courses as $one) {
            foreach ($one['items'] as $item) {
                $stopOf[$one['course']->getId()->toRfc4122() . '|' . $item['key']] = $item['stop'];
            }
        }

        return $stopOf;
    }

    /**
     * @param list<ServicePlate> $plates
     *
     * @return list<ServiceTray> every tray with a plate of the course
     */
    public function trays(array $plates): array
    {
        return $this->serviceTrayRepository->findIn(Vec\unique(Vec\filter_nulls(Vec\map($plates, static fn (ServicePlate $plate): ?string => $plate->getTray()?->getId()->toRfc4122()))));
    }

    /** @return array<string, list<string>> who dishes at each stop, by stop id, as the roster names them, for "{cook} dishes here" on Next (sc-1361) */
    public function cooksByStop(Event $event): array
    {
        $atStations = Vec\filter($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $one): bool => null !== $one->getStation());

        return Dict\map(
            Dict\group_by($atStations, static fn (StaffMember $one): string => $one->getStation()?->getId()->toRfc4122() ?? ''),
            static fn (array $cooks): array => Vec\map($cooks, static fn (StaffMember $one): string => $one->getFullName()),
        );
    }

    /**
     * @param Closure(User): string $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}}|null
     */
    private function paused(ServiceTray $tray, Closure $nameOf): ?array
    {
        $pause = $tray->pausedSince();

        if (null === $pause) {
            return null;
        }

        return $this->step($tray, $pause, $nameOf);
    }

    /**
     * @param Closure(User): string $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}}|null who gave the tray to its waiter, for "Given to you by {lead}" on Next (sc-34107)
     */
    private function given(ServiceTray $tray, Closure $nameOf): ?array
    {
        $give = $tray->given();

        return null === $give ? null : $this->step($tray, $give, $nameOf);
    }

    /**
     * @param array{at: string, by: string, ...} $step
     * @param Closure(User): string              $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}}
     */
    private function step(ServiceTray $tray, array $step, Closure $nameOf): array
    {
        $by = $tray->getWaiter()->getId()->toRfc4122() === $step['by'] ? $tray->getWaiter() : $this->userRepository->find(Uuid::fromString($step['by']));

        return ['at' => $step['at'], 'by' => ['id' => $step['by'], 'name' => null === $by ? '' : $nameOf($by)]];
    }

    /**
     * @param list<ServicePlate>                              $onTrays
     * @param non-empty-list<array{id: string, name: string}> $stops
     * @param array<string, string>                           $stopOf
     * @param array<string, list<string>>                     $cooks   from cooksByStop
     * @param Closure(User): string                           $nameOf
     */
    public function tray(ServiceTray $tray, array $onTrays, array $stops, array $stopOf, array $cooks, string $passId, Closure $nameOf): array
    {
        $plates = Vec\filter($onTrays, static fn (ServicePlate $plate): bool => $plate->getTray() === $tray);
        $marks = [];

        foreach ($plates as $plate) {
            foreach ($plate->onThePlate() as $item) {
                $stop = $stopOf[$plate->getCourse()->getId()->toRfc4122() . '|' . $item['key']] ?? $passId;
                $marks[$stop][] = ['plateId' => $plate->getId()->toRfc4122(), 'item' => $item['key'], 'mark' => ($plate->getMarks()[$item['key']] ?? null)?->value, 'at' => $plate->getMarkedAt()[$item['key']] ?? null];
            }
        }

        return [
            'id' => $tray->getId()->toRfc4122(),
            'courseId' => $tray->getCourse()->getId()->toRfc4122(),
            'table' => $tray->getTableKey(),
            'waiter' => ['id' => $tray->getWaiter()->getId()->toRfc4122(), 'name' => $nameOf($tray->getWaiter())],
            'plates' => Vec\map($plates, static fn (ServicePlate $plate): string => $plate->getId()->toRfc4122()),
            'stops' => Vec\map(
                Vec\filter($stops, static fn (array $stop): bool => $stop['id'] === $passId || isset($marks[$stop['id']])),
                static fn (array $stop): array => [...$stop, 'cooks' => $cooks[$stop['id']] ?? [], 'marks' => $marks[$stop['id']] ?? []],
            ),
            'steps' => $tray->getSteps(),
            'paused' => $this->paused($tray, $nameOf),
            'given' => $this->given($tray, $nameOf),
            'done' => Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage()),
        ];
    }
}
