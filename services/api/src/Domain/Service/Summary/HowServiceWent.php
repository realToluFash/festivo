<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Service\ServingTables;
use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServicePlate;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\GuestRequestRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceStepRepository;
use App\Repository\ServiceTrayRepository;
use DateTimeZone;
use Psl\Dict;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * The night's figures once service has ended, as its steps stand when read (sc-4029). Waits are seconds, and an item with no name is chef's choice.
 *
 * @phpstan-import-type CourseRow from CourseCards
 * @phpstan-import-type SentBackRow from CourseCards
 * @phpstan-import-type KitchenRow from CourseCards
 * @phpstan-import-type RanOutRow from ItemsRanOut
 * @phpstan-import-type FlagRow from FlaggedGuests
 * @phpstan-import-type SectionRow from SectionsWorked
 * @phpstan-import-type RequestRow from RequestsRaised
 * @phpstan-import-type DeclinedRow from RequestsRaised
 *
 * @phpstan-type Summary array{startedAt: string, endedAt: string, staffErased: bool, guestsErased: bool, firstDay: string, courses: list<CourseRow>, sentBack: list<SentBackRow>, kitchen: list<KitchenRow>, ranOut: list<RanOutRow>, flags: list<FlagRow>, sections: list<SectionRow>, requests: list<RequestRow>, declined: list<DeclinedRow>}
 */
final readonly class HowServiceWent
{
    public function __construct(
        private ServiceEnd $serviceEnd,
        private ServiceStepRepository $serviceStepRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceItemRepository $serviceItemRepository,
        private ServiceTrayRepository $serviceTrayRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private GuestRequestRepository $guestRequestRepository,
        private ServingTables $servingTables,
        private ServingStationsInterface $servingStations,
        private ItemsRanOut $itemsRanOut,
        private FlaggedGuests $flaggedGuests,
        private SectionsWorked $sectionsWorked,
        private RequestsRaised $requestsRaised,
        private ClockInterface $clock,
    ) {
    }

    /** @return Summary */
    public function of(Event $event): array
    {
        $night = $this->night($event);
        $courses = $night->menu->courses();

        return [
            'startedAt' => $night->time($night->started),
            'endedAt' => $night->time($night->ended),
            'staffErased' => $event->isServiceAttributionErased(),
            'guestsErased' => $event->isGuestDetailsErased(),
            'firstDay' => $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d'),
            'courses' => Vec\map($courses, static fn (MenuCourse $course): array => CourseCards::course($course, $night)),
            'sentBack' => Vec\map(
                Vec\filter($courses, static fn (MenuCourse $course): bool => isset($night->fired[$course->getId()->toRfc4122()])),
                static fn (MenuCourse $course): array => CourseCards::owed($course, $night->replay),
            ),
            'kitchen' => Vec\map($courses, static fn (MenuCourse $course): array => CourseCards::kitchen($course, $night)),
            'ranOut' => $this->itemsRanOut->of($night),
            'flags' => $event->isGuestDetailsErased() ? [] : $this->flaggedGuests->of($night),
            'sections' => $this->sectionsWorked->of($night),
            'requests' => $this->requestsRaised->counts($night),
            'declined' => $this->requestsRaised->declined($night),
        ];
    }

    private function night(Event $event): Night
    {
        $end = $this->serviceEnd->of($event) ?? throw new ApiException(ErrorCode::ServiceNotEnded, 'service.not_ended');
        $ended = $end['at'];
        $plates = $this->servicePlateRepository->findOnEvent($event);
        $items = $this->serviceItemRepository->findOnEvent($event);
        $replay = ServiceReplay::of($this->serviceStepRepository->findOnEvent($event), $plates, $items, $ended, $this->clock->now());
        $here = Dict\from_entries(Vec\map(
            Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->getGuest()->hasArrived()),
            static fn (ServicePlate $plate): array => [$plate->getGuest()->getId()->toRfc4122(), $plate->getGuest()],
        ));

        return new Night(
            $event,
            $end['run']->getStartedAt(),
            $ended,
            $replay,
            new MenuItems($this->servingStations->of($event)),
            $items,
            $this->serviceFiringRepository->firstFiredOn($event),
            $this->servingTables->of($event),
            $this->serviceTrayRepository->findOnEvent($event),
            $this->guestRequestRepository->findOnEvent($event),
            $here,
            Vec\filter($replay->lastStanding(), static fn (PlateMoment $plate): bool => $plate->isOrder && isset($here[$plate->guest])),
        );
    }
}
