<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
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

    /** @return array<string, list<string>> who dishes at each stop, by stop id, as the roster names them, for "{cook} dishes here" on Next (sc-1361) */
    public function cooksByStop(Event $event): array
    {
        $cooks = [];

        foreach ($this->staffMemberRepository->findOnEvent($event) as $one) {
            foreach (Vec\filter_nulls([$one->getStation(), $one->getAsWellStation()]) as $station) {
                $cooks[$station->getId()->toRfc4122()][] = $one->getFullName();
            }
        }

        return $cooks;
    }

    /**
     * @param Closure(?User): string $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}|null}|null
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
     * @param Closure(?User): string $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}|null}|null who gave the tray to its waiter, for "Given to you by {lead}" on Next (sc-34107)
     */
    private function given(ServiceTray $tray, Closure $nameOf): ?array
    {
        $give = $tray->given();

        return null === $give ? null : $this->step($tray, $give, $nameOf);
    }

    /**
     * @param array{at: string, by: ?string, ...} $step
     * @param Closure(?User): string              $nameOf
     *
     * @return array{at: string, by: array{id: string, name: string}|null}
     */
    private function step(ServiceTray $tray, array $step, Closure $nameOf): array
    {
        return ['at' => $step['at'], 'by' => $this->stepBy($tray, $step, $nameOf)];
    }

    /**
     * @param array{by: ?string, ...} $step
     * @param Closure(?User): string  $nameOf
     *
     * @return array{id: string, name: string}|null none once who took it is erased (sc-207713)
     */
    public function stepBy(ServiceTray $tray, array $step, Closure $nameOf): ?array
    {
        if (null === $step['by']) {
            return null;
        }

        $waiter = $tray->getWaiter();
        $by = $waiter?->getId()->toRfc4122() === $step['by'] ? $waiter : $this->userRepository->find(Uuid::fromString($step['by']));

        return self::kept($step['by'], $by, $nameOf);
    }

    /**
     * @param Closure(?User): string $nameOf
     *
     * @return array{id: string, name: string}|null none once the event's service names are erased (sc-207713), and a former member once only their account is deleted (sc-206806)
     */
    public static function waiter(ServiceTray $tray, Closure $nameOf): ?array
    {
        return self::person($tray->getWaiter(), $tray->getEvent(), $nameOf);
    }

    /**
     * Who did something that somebody did, from the row's own link.
     *
     * @param Closure(?User): string $nameOf
     *
     * @return array{id: string, name: string}|null none once the event's service names are erased (sc-207713), and a former member once only their account is deleted (sc-206806)
     */
    public static function person(?User $user, Event $event, Closure $nameOf): ?array
    {
        return null === $user && $event->isServiceAttributionErased() ? null : ['id' => $user?->getId()->toRfc4122() ?? '', 'name' => $nameOf($user)];
    }

    /**
     * The same from an id kept in a row's JSON, which outlives the account it was: `$user` is whoever has it now.
     *
     * @param Closure(?User): string $nameOf
     *
     * @return array{id: string, name: string}|null
     */
    public static function kept(?string $id, ?User $user, Closure $nameOf): ?array
    {
        return null === $id ? null : ['id' => $id, 'name' => $nameOf($user)];
    }

    /**
     * @param list<ServicePlate>                              $onTrays
     * @param non-empty-list<array{id: string, name: string}> $stops
     * @param array<string, string>                           $stopOf
     * @param array<string, list<string>>                     $cooks   from cooksByStop
     * @param Closure(?User): string                          $nameOf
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
            'waiter' => self::waiter($tray, $nameOf),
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
