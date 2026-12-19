<?php

declare(strict_types=1);

namespace App\Domain\Service\Team;

use App\Domain\Staff\Attendance\ClockWindow;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\StationPlan;
use App\Domain\Staff\Station\StationRules;
use App\Domain\Staff\WhosHere\Model\WhosHerePlace;
use App\Domain\Staff\WhosHere\WhosHereReader;
use App\Entity\StaffMember;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/** Team's move (sc-36034): who is on a station, and nothing else. Never queued: a move made on a view that no longer shows where the person is gets a 409 naming who moved them. */
final readonly class TeamMoves
{
    public function __construct(
        private TeamBoard $teamBoard,
        private WhosHereReader $whosHereReader,
        private StationPlan $stationPlan,
        private RosterNames $rosterNames,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /**
     * @param list<string> $seen    the person's stations as the lead's Team showed them
     * @param ?bool        $instead null for someone on no station, who is asked nothing
     */
    public function move(StaffMember $person, string $stationId, ?bool $instead, array $seen, User $by): void
    {
        $event = $person->getEvent();
        $place = Iter\search($this->teamBoard->places($event), static fn (array $one): bool => $one['id'] === $stationId)
            ?? throw ApiException::validation([StationRules::violation('station', 'service.team_not_a_station')]);
        $here = $this->whosHereReader->place($event, $person);

        if (null === $here || WhosHerePlace::HERE !== $here->list) {
            throw ApiException::validation([StationRules::violation('person', 'service.team_not_here')]);
        }

        if (!$this->teamBoard->works($person, $place['kind'])) {
            $parameters = ['{name}' => $person->getFullName(), '{station}' => $place['name']];

            throw new ApiException(ErrorCode::StationNotWorked, 'service.station_not_worked', parameters: $parameters);
        }

        $this->stationPlan->team($person, $stationId, true === $instead, ClockWindow::endOf($here->shift)->setTimezone(new DateTimeZone('UTC')), $by, function () use ($person, $seen, $instead): void {
            $this->entityManager->refresh($person);
            $stations = TeamBoard::stationsOf($person);

            if (Vec\sort(Vec\map($stations, TeamBoard::idOf(...))) !== Vec\sort($seen)) {
                throw $this->beaten($person, $stations);
            }

            if (2 === Iter\count($stations) && true !== $instead) {
                throw ApiException::validation([StationRules::violation('instead', 'service.team_two_most')]);
            }
        });
    }

    /** @param list<StaffStation> $stations where they are now */
    private function beaten(StaffMember $person, array $stations): ApiException
    {
        $by = $person->getStationsBy();
        $lead = null === $by ? '' : $this->rosterNames->of($person->getEvent())($by);
        $named = Vec\map($stations, static fn (StaffStation $one): array => ['id' => TeamBoard::idOf($one), 'name' => $one->getSection()?->getName() ?? $one->getName()]);

        return new ApiException(ErrorCode::TeamMoved, 'service.team_moved', members: [
            'person' => ['id' => $person->getId()->toRfc4122(), 'name' => $person->getFullName()],
            'movedBy' => null === $by ? null : ['id' => $by->getId()->toRfc4122(), 'name' => $lead],
            'stations' => $named,
        ], parameters: ['{lead}' => $lead, '{name}' => $person->getFullName(), '{station}' => Str\join(Vec\map($named, static fn (array $one): string => $one['name']), ', ')]);
    }
}
