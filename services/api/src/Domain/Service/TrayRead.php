<?php

declare(strict_types=1);

namespace App\Domain\Service;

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

    /** @return list<string> who dishes at the stop, as the roster names them, for "{cook} dishes here" on Next (sc-1361) */
    private function cooksAt(ServiceTray $tray, string $stopId): array
    {
        return Vec\map(
            Vec\filter($this->staffMemberRepository->findOnEvent($tray->getEvent()), static fn (StaffMember $one): bool => $one->getStation()?->getId()->toRfc4122() === $stopId),
            static fn (StaffMember $one): string => $one->getFullName(),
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

        $by = $tray->getWaiter()->getId()->toRfc4122() === $pause['by'] ? $tray->getWaiter() : $this->userRepository->find(Uuid::fromString($pause['by']));

        return ['at' => $pause['at'], 'by' => ['id' => $pause['by'], 'name' => null === $by ? '' : $nameOf($by)]];
    }

    /**
     * @param list<ServicePlate>                              $onTrays
     * @param non-empty-list<array{id: string, name: string}> $stops
     * @param array<string, string>                           $stopOf
     * @param Closure(User): string                           $nameOf
     */
    public function tray(ServiceTray $tray, array $onTrays, array $stops, array $stopOf, string $passId, Closure $nameOf): array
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
                fn (array $stop): array => [...$stop, 'cooks' => $this->cooksAt($tray, $stop['id']), 'marks' => $marks[$stop['id']] ?? []],
            ),
            'steps' => $tray->getSteps(),
            'paused' => $this->paused($tray, $nameOf),
            'done' => Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage()),
        ];
    }
}
