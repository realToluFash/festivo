<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\RosterOrder;
use App\Domain\Staff\Station\StationSerialiser;
use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Entity\SeatingSection;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Enum\RequestOutcome;
use App\Locale\NameNormaliser;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use App\Repository\StationSpellRepository;
use App\Repository\UserRepository;
use Closure;
use Collator;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * Each section and each person who worked it: on it during service, or a tray started, a guest ticked Served or a request closed at its tables (sc-4029). Nobody is ranked: people keep the roster's order.
 *
 * @phpstan-type PersonFigures array{name: string, tables: int, served: int, trays: int, done: int, declined: int}
 * @phpstan-type SectionRow array{id: ?string, name: ?string, tables: int, served: int, medianWait: ?float, trays: int, done: int, declined: int, people: list<PersonFigures>}
 */
final readonly class SectionsWorked
{
    public function __construct(
        private StationSerialiser $stationSerialiser,
        private StationSpellRepository $stationSpellRepository,
        private StaffMemberRepository $staffMemberRepository,
        private StaffShiftRepository $staffShiftRepository,
        private UserRepository $userRepository,
        private RosterNames $rosterNames,
    ) {
    }

    /** @return list<SectionRow> by name, then the tables in no section; empty with no tables at all */
    public function of(Night $night): array
    {
        $tables = $night->tables;
        $trays = $night->trays;
        $requests = Vec\filter($night->requests, static fn (GuestRequest $one): bool => $one->isClosed());

        if ([] === $tables) {
            return [];
        }

        $sectionOf = Dict\from_entries(Vec\map($tables, static fn (ServingTable $table): array => [$table->key, $table->section?->getId()->toRfc4122() ?? '']));
        $at = static fn (string $table): ?string => $sectionOf[$table] ?? null;
        $plates = $night->replay->lastStanding();
        $people = $this->people($night, $at, $plates, $requests);
        $rows = Vec\map($this->sections($night->event), static fn (SeatingSection $section): array => ['id' => $section->getId()->toRfc4122(), 'name' => $section->getName()]);

        if (Iter\contains($sectionOf, '')) {
            $rows[] = ['id' => null, 'name' => null];
        }

        return Vec\map($rows, static function (array $row) use ($at, $sectionOf, $plates, $people, $trays, $requests): array {
            $id = $row['id'] ?? '';
            $orders = Vec\filter($plates, static fn (PlateMoment $plate): bool => $plate->isOrder && $plate->isServed() && $at($plate->table) === $id);
            $closed = Vec\filter($requests, static fn (GuestRequest $request): bool => $at($request->getTableKey()) === $id);

            return [
                ...$row,
                'tables' => Iter\count(Vec\filter(Vec\values($sectionOf), static fn (string $section): bool => $section === $id)),
                'served' => Iter\count(Vec\unique(Vec\map($orders, static fn (PlateMoment $plate): string => $plate->guest))),
                'medianWait' => Waits::median(Vec\filter_nulls(Vec\map($orders, static fn (PlateMoment $plate): ?float => $plate->wait()))),
                'trays' => Iter\count(Vec\filter($trays, static fn (ServiceTray $tray): bool => $at($tray->getTableKey()) === $id)),
                'done' => Iter\count(Vec\filter($closed, static fn (GuestRequest $request): bool => RequestOutcome::Done === $request->getOutcome())),
                'declined' => Iter\count(Vec\filter($closed, static fn (GuestRequest $request): bool => RequestOutcome::Declined === $request->getOutcome())),
                'people' => $people[$id] ?? [],
            ];
        });
    }

    /** @return list<SeatingSection> */
    private function sections(Event $event): array
    {
        $collator = new Collator('root');
        $collator->setAttribute(Collator::NUMERIC_COLLATION, Collator::ON);

        return Vec\sort($this->stationSerialiser->sections($event), static fn (SeatingSection $a, SeatingSection $b): int => (int) $collator->compare($a->getName(), $b->getName()));
    }

    /**
     * @param Closure(string): ?string $at
     * @param list<PlateMoment>        $plates
     * @param list<GuestRequest>       $requests
     *
     * @return array<string, list<PersonFigures>> by section id, '' for none
     */
    private function people(Night $night, Closure $at, array $plates, array $requests): array
    {
        if ($night->event->isStaffingErased() || $night->event->isServiceAttributionErased()) {
            return [];
        }

        $accountOf = $this->rosterNames->accountOf($night->event);
        $nameOf = $this->rosterNames->of($night->event);
        $names = [];
        $worked = [];

        foreach ($this->roster($night->event) as $entry) {
            $names[$accountOf($entry)?->getId()->toRfc4122() ?? $entry->getId()->toRfc4122()] ??= $entry->getFullName();
        }

        $onRoster = Dict\flip(Vec\map(Vec\keys($names), static fn (int|string $id): string => (string) $id));

        foreach ($this->stationSpellRepository->findOnSectionsDuring($night->event, $night->started, $night->ended) as $spell) {
            $person = $spell->getPerson();
            $section = $spell->getStation()->getSection()?->getId()->toRfc4122() ?? '';
            $worked[$section][$accountOf($person)?->getId()->toRfc4122() ?? $person->getId()->toRfc4122()] ??= [];
        }

        $served = [];

        foreach ($plates as $plate) {
            if ($plate->isOrder && $plate->isServed()) {
                $served[$at($plate->table) ?? 'gone'][$plate->guest] = true;
            }
        }

        foreach ($plates as $plate) {
            $section = $at($plate->table) ?? 'gone';

            foreach ($plate->ticks() as $tick) {
                if (null === $tick['by']) {
                    continue;
                }

                $worked[$section][$tick['by']] ??= [];

                if (isset($served[$section][$plate->guest])) {
                    $worked[$section][$tick['by']]['tables'][$plate->table] = true;
                    $worked[$section][$tick['by']]['guests'][$plate->guest] = true;
                }
            }
        }

        foreach ($night->trays as $tray) {
            $by = $tray->getSteps()[0]['by'];

            if (null !== $by) {
                $worked[$at($tray->getTableKey()) ?? 'gone'][$by]['trays'][] = true;
            }
        }

        foreach ($requests as $request) {
            $by = $request->getClosedBy()?->getId()->toRfc4122();

            if (null !== $by) {
                $worked[$at($request->getTableKey()) ?? 'gone'][$by][RequestOutcome::Done === $request->getOutcome() ? 'done' : 'declined'][] = true;
            }
        }

        return Dict\map($worked, function (array $theirs) use ($names, $onRoster, $nameOf): array {
            $rows = [];

            foreach ($theirs as $id => $did) {
                $account = isset($names[$id]) ? null : $this->userRepository->find(Uuid::fromString($id));
                $name = $names[$id] ?? (null === $account ? null : $nameOf($account));

                if (null !== $name) {
                    $rows[] = [
                        'order' => [$onRoster[$id] ?? \PHP_INT_MAX, NameNormaliser::key($name)],
                        'figures' => [
                            'name' => $name,
                            'tables' => Iter\count($did['tables'] ?? []),
                            'served' => Iter\count($did['guests'] ?? []),
                            'trays' => Iter\count($did['trays'] ?? []),
                            'done' => Iter\count($did['done'] ?? []),
                            'declined' => Iter\count($did['declined'] ?? []),
                        ],
                    ];
                }
            }

            return Vec\map(Vec\sort_by($rows, static fn (array $row): array => $row['order']), static fn (array $row): array => $row['figures']);
        });
    }

    /** @return list<StaffMember> */
    private function roster(Event $event): array
    {
        $shifts = [];

        foreach ($this->staffShiftRepository->findOnEvent($event) as $shift) {
            foreach ($shift->getPeople() as $person) {
                $shifts[$person->getId()->toRfc4122()][] = $shift;
            }
        }

        return RosterOrder::sort($this->staffMemberRepository->findOnEvent($event), $shifts);
    }
}
