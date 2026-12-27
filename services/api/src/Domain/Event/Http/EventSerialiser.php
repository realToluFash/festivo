<?php

declare(strict_types=1);

namespace App\Domain\Event\Http;

use App\Address\Model\Address;
use App\Domain\Event\Cover\CoverMeasurer;
use App\Domain\Event\Cover\CoverPhotoProcessor;
use App\Domain\Event\Cover\EventCoverEditor;
use App\Domain\Event\Cover\WholePicture;
use App\Domain\Event\Deletion\DeleteRefusal;
use App\Domain\Event\EventDayCount;
use App\Domain\Event\EventVenue;
use App\Domain\Event\Model\ReplyDeadline;
use App\Entity\Event;
use App\Entity\EventCover;
use App\Enum\EventPhase;
use App\Enum\Permission;
use App\Http\Access\EventScope;
use App\Http\Access\Grants;
use App\Repository\EventCoverRepository;
use App\Storage\ObjectStore;
use DateTimeZone;
use Psl\Vec;
use Psr\Clock\ClockInterface;

final readonly class EventSerialiser
{
    public function __construct(
        private EventCoverRepository $eventCoverRepository,
        private CoverMeasurer $coverMeasurer,
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private DeleteRefusal $deleteRefusal,
    ) {
    }

    /** @return array{id: string, organisationId: string, organisationCountry: string, name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, dayCount: int, currency: string, cover: ?array{position: int, description: ?string, sizes: list<array{width: int, url: string}>, width: ?int, height: ?int, guestsCanOpen: bool, outOfDate: bool}, venue: ?array{name: ?string, address: ?array{formatted: string, line1: ?string, line2: ?string, city: ?string, region: ?string, postalCode: ?string, countryCode: ?string, latitude: ?float, longitude: ?float, placeId: ?string}}, arrivalNote: ?string, guestsCanWrite: bool, replyBy: ?string, repliesCloseAt: ?string, repliesClosedOn: ?string, hosts: list<string>, thankYou: ?string, madeLiveAt: ?string, pausedAt: ?string, phase: string, concludedAt: ?string, deleteRefusedBecause: ?string, createdAt: string, permissions: list<string>, roleOnEvent: ?string} */
    public function event(Event $event, Grants $grants): array
    {
        $cover = $this->eventCoverRepository->findOneForEvent($event);

        if (null !== $cover) {
            $this->coverMeasurer->measure($cover);
        }

        return $this->serialise($event, $cover, $grants, $this->deleteRefusal->of($event));
    }

    /**
     * @param list<Event> $events
     *
     * @return list<array{id: string, organisationId: string, organisationCountry: string, name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, dayCount: int, currency: string, cover: ?array{position: int, description: ?string, sizes: list<array{width: int, url: string}>, width: ?int, height: ?int, guestsCanOpen: bool, outOfDate: bool}, venue: ?array{name: ?string, address: ?array{formatted: string, line1: ?string, line2: ?string, city: ?string, region: ?string, postalCode: ?string, countryCode: ?string, latitude: ?float, longitude: ?float, placeId: ?string}}, arrivalNote: ?string, guestsCanWrite: bool, replyBy: ?string, repliesCloseAt: ?string, repliesClosedOn: ?string, hosts: list<string>, thankYou: ?string, madeLiveAt: ?string, pausedAt: ?string, phase: string, concludedAt: ?string, deleteRefusedBecause: ?string, createdAt: string, permissions: list<string>, roleOnEvent: ?string}>
     */
    public function events(array $events, EventScope $scope): array
    {
        $covers = $this->eventCoverRepository->findForEvents($events);
        $refusals = $this->deleteRefusal->forEvents($events);

        return Vec\map($events, fn (Event $event): array => $this->serialise(
            $event,
            $covers[$event->getId()->toRfc4122()] ?? null,
            $scope->on($event->getId()) ?? Grants::only([]),
            $refusals[$event->getId()->toRfc4122()] ?? null,
        ));
    }

    /** @return array{id: string, organisationId: string, organisationCountry: string, name: string, type: string, status: string, startsAt: string, endsAt: string, timeZone: string, dayCount: int, currency: string, cover: ?array{position: int, description: ?string, sizes: list<array{width: int, url: string}>, width: ?int, height: ?int, guestsCanOpen: bool, outOfDate: bool}, venue: ?array{name: ?string, address: ?array{formatted: string, line1: ?string, line2: ?string, city: ?string, region: ?string, postalCode: ?string, countryCode: ?string, latitude: ?float, longitude: ?float, placeId: ?string}}, arrivalNote: ?string, guestsCanWrite: bool, replyBy: ?string, repliesCloseAt: ?string, repliesClosedOn: ?string, hosts: list<string>, thankYou: ?string, madeLiveAt: ?string, pausedAt: ?string, phase: string, concludedAt: ?string, deleteRefusedBecause: ?string, createdAt: string, permissions: list<string>, roleOnEvent: ?string} */
    private function serialise(Event $event, ?EventCover $cover, Grants $grants, ?string $deleteRefusedBecause): array
    {
        $venue = EventVenue::of($event);
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $this->clock->now());
        $zone = new DateTimeZone($event->getTimeZone());
        $deadline = ReplyDeadline::of($event);

        return [
            'id' => $event->getId()->toRfc4122(),
            'organisationId' => $event->getOrganisation()->getId()->toRfc4122(),
            'organisationCountry' => $event->getOrganisation()->getCountryCode(),
            'name' => $event->getName(),
            'type' => $event->getType()->value,
            'status' => $event->getStatus()->value,
            'startsAt' => $event->getStartsAt()->format(\DATE_ATOM),
            'endsAt' => $event->getEndsAt()->format(\DATE_ATOM),
            'timeZone' => $event->getTimeZone(),
            'dayCount' => EventDayCount::of($event->getStartsAt(), $event->getEndsAt(), $zone),
            'currency' => $event->getCurrency(),
            'cover' => null === $cover ? null : [
                ...$this->cover($cover),
                'width' => $cover->getWidth(),
                'height' => $cover->getHeight(),
                'guestsCanOpen' => $cover->guestsCanOpen(),
                'outOfDate' => WholePicture::isOutOfDate($cover),
            ],
            'venue' => null === $venue ? null : ['name' => $venue->name, 'address' => null === $venue->address ? null : $this->address($venue->address)],
            'arrivalNote' => $event->getArrivalNote(),
            'guestsCanWrite' => $event->guestsCanWrite(),
            'replyBy' => $deadline?->day,
            'repliesCloseAt' => $deadline?->closesAt()->format(\DATE_ATOM),
            'repliesClosedOn' => ReplyDeadline::closedOn($event, $this->clock->now()),
            'hosts' => $event->getHosts(),
            'thankYou' => $event->getThankYou(),
            'madeLiveAt' => $event->getMadeLiveAt()?->format(\DATE_ATOM),
            'pausedAt' => EventPhase::Paused === $phase ? $event->getPausedAt()?->format(\DATE_ATOM) : null,
            'phase' => $phase->value,
            'concludedAt' => EventPhase::Finished === $phase ? ($event->getEndedAt()?->setTimezone($zone) ?? $event->getEndsAt())->format(\DATE_ATOM) : null,
            'deleteRefusedBecause' => $deleteRefusedBecause,
            'createdAt' => $event->getCreatedAt()->format(\DATE_ATOM),
            // What the caller may do on this event: a Member's come from their role on it, not from the organisation (sc-29915).
            'permissions' => Vec\map(Vec\filter(Permission::cases(), $grants->allows(...)), static fn (Permission $permission): string => $permission->value),
            'roleOnEvent' => $grants->eventRole()?->value,
        ];
    }

    /** The cover as the event's page has it, for a page that shows nothing else of the event (sc-1526). @return ?array{position: int, description: ?string, sizes: list<array{width: int, url: string}>} */
    public function coverOf(Event $event): ?array
    {
        $cover = $this->eventCoverRepository->findOneForEvent($event);

        return null === $cover ? null : $this->cover($cover);
    }

    /** @return array{position: int, description: ?string, sizes: list<array{width: int, url: string}>} */
    private function cover(EventCover $cover): array
    {
        $sizes = [];
        foreach (CoverPhotoProcessor::SIZES as $size => $width) {
            $sizes[] = ['width' => $width, 'url' => $this->objectStore->publicUrl(EventCoverEditor::sizeKey($cover->getPhotoKey(), $size))];
        }

        return [
            'position' => $cover->getPosition(),
            'description' => $cover->getDescription(),
            'sizes' => $sizes,
        ];
    }

    /** @return array{formatted: string, line1: ?string, line2: ?string, city: ?string, region: ?string, postalCode: ?string, countryCode: ?string, latitude: ?float, longitude: ?float, placeId: ?string} */
    private function address(Address $address): array
    {
        return [
            'formatted' => $address->formatted,
            'line1' => $address->line1,
            'line2' => $address->line2,
            'city' => $address->city,
            'region' => $address->region,
            'postalCode' => $address->postalCode,
            'countryCode' => $address->countryCode,
            'latitude' => $address->latitude,
            'longitude' => $address->longitude,
            'placeId' => $address->placeId,
        ];
    }
}
