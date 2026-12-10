<?php

declare(strict_types=1);

namespace App\Domain\Event;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Staff\StaffPlan;
use App\Domain\Staff\Station\StationPlan;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use Doctrine\ORM\EntityManagerInterface;

final readonly class EventCreator
{
    public const string CREATED = 'event.created';

    public function __construct(
        private EventRules $eventRules,
        private VenueResolver $venueResolver,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private StaffPlan $staffPlan,
        private StationPlan $stationPlan,
        private BillingReadOnlyInterface $billingReadOnly,
    ) {
    }

    /** @param array{name: ?string, type: ?string, startsAt: ?string, endsAt: ?string, timeZone: ?string, currency: ?string, venue: array{name?: ?string, address?: ?string, addressId?: ?string}|null, arrivalNote?: ?string, hosts?: list<string>} $fields zone and currency default to the organisation's, and hosts left out are none */
    public function create(Organisation $organisation, User $by, array $fields): Event
    {
        $this->billingReadOnly->requireNewWork($organisation);
        $checked = $this->eventRules->check([
            'name' => $fields['name'],
            'type' => $fields['type'],
            'startsAt' => $fields['startsAt'],
            'endsAt' => $fields['endsAt'],
            'timeZone' => $fields['timeZone'] ?? $organisation->getTimezone(),
            'currency' => $fields['currency'] ?? $organisation->getCurrency(),
            'venue' => $fields['venue'],
            'arrivalNote' => $fields['arrivalNote'] ?? null,
            'hosts' => $fields['hosts'] ?? [],
        ], $by);

        $event = new Event($organisation, $checked['name'], $checked['type'], $checked['startsAt'], $checked['endsAt'], $checked['currency']);
        EventVenue::write($event, $checked['venue'] ?? null);
        $event->setArrivalNote($checked['arrivalNote'] ?? null);
        $event->setHosts($checked['hosts'] ?? []);
        $this->entityManager->persist($event);
        $this->staffPlan->suggest($event);
        $this->stationPlan->suggest($event);

        $this->auditor->record(self::CREATED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), self::recorded($event));

        $this->entityManager->flush();
        $this->venueResolver->saved($checked['venue'] ?? null, $by);

        return $event;
    }

    /** @return array<string, array{0: mixed, 1: mixed}> */
    public static function recorded(Event $event): array
    {
        return [
            'organisation' => [null, $event->getOrganisation()->getId()->toRfc4122()],
            'name' => [null, $event->getName()],
            'type' => [null, $event->getType()->value],
            'startsAt' => [null, $event->getStartsAt()->format(\DATE_ATOM)],
            'endsAt' => [null, $event->getEndsAt()->format(\DATE_ATOM)],
            'timeZone' => [null, $event->getTimeZone()],
            'currency' => [null, $event->getCurrency()],
            ...Auditor::diff([], EventEditor::venueRecorded($event)),
            ...null === $event->getArrivalNote() ? [] : ['arrivalNote' => [null, $event->getArrivalNote()]],
            ...[] === $event->getHosts() ? [] : ['hosts' => [null, $event->getHosts()]],
        ];
    }
}
