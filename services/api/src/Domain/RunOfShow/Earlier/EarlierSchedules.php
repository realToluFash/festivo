<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Earlier;

use App\Domain\RunOfShow\Assistant\RunningOrderProposer;
use App\Domain\RunOfShow\Model\EarlierItem;
use App\Domain\RunOfShow\Model\EarlierPreview;
use App\Domain\RunOfShow\ScheduleRules;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Entity\User;
use App\Enum\EventPhase;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use App\Repository\ScheduleItemRepository;
use Psl\Hash;
use Psl\Iter;
use Psl\Json;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The schedules an empty one may start from (sc-206154): the organisation's other events that start before it, have an item and whose schedule the reader can read. Never another organisation's, even for someone in both. */
final readonly class EarlierSchedules
{
    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private EventRepository $eventRepository,
        private MembershipDirectoryInterface $membershipDirectory,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<array{event: Event, items: int}> newest start first */
    public function before(Event $event, User $reader): array
    {
        return $this->scheduleItemRepository->eventsWithItemsBefore($event, $this->readable($event, $reader));
    }

    /** One the reader may start from, or 404 as for one that does not exist. */
    public function find(Event $event, User $reader, string $id): Event
    {
        $found = Uuid::isValid($id) ? $this->eventRepository->find(Uuid::fromString($id)) : null;

        if (null === $found || !$this->startsFrom($event, $found, $this->readable($event, $reader))) {
            throw ApiException::notFound('access.not_found');
        }

        return $found;
    }

    public function preview(Event $source, Event $into): EarlierPreview
    {
        $finished = EventPhase::Finished === EventPhase::of($source->getStatus(), $source->getStartsAt(), $source->getEndsAt(), $this->clock->now());
        $items = Vec\sort_by(
            Vec\map($this->scheduleItemRepository->findOnEvent($source), static fn (ScheduleItem $item): EarlierItem => self::carried($item, $source, $into, $finished)),
            static fn (EarlierItem $item): string => $item->startsAt->format('Y-m-d H:i:s'),
        );
        $seal = Hash\hash(Json\encode([
            $source->getName(),
            $finished,
            $into->getTimeZone(),
            Vec\map($items, static fn (EarlierItem $item): array => [
                $item->id,
                $item->title,
                $item->startsAt->format('Y-m-d H:i:s'),
                $item->lengthMinutes,
                $item->place,
                $item->ownerRole,
                $item->fixedTime,
                $item->ranMinutes,
                $item->leftOut,
            ]),
        ]), Hash\Algorithm::Sha256);

        return new EarlierPreview($source, $finished, $seal, $items);
    }

    /** @return list<Uuid>|null null for every event in the organisation */
    private function readable(Event $event, User $reader): ?array
    {
        $scope = $this->membershipDirectory->eventScopeIn($reader, $event->getOrganisation()->getId());

        return null === $scope ? [] : $scope->eventsHolding(Permission::RunOfShowRead);
    }

    /** @param list<Uuid>|null $readable */
    private function startsFrom(Event $event, Event $found, ?array $readable): bool
    {
        return !$found->getId()->equals($event->getId())
            && $found->getOrganisation()->getId()->equals($event->getOrganisation()->getId())
            && !$found->isDeleted()
            && $found->getStartsAt() < $event->getStartsAt()
            && (null === $readable || Iter\any($readable, static fn (Uuid $one): bool => $one->equals($found->getId())))
            && $this->scheduleItemRepository->countOnEvent($found) > 0;
    }

    private static function carried(ScheduleItem $item, Event $source, Event $into, bool $finished): EarlierItem
    {
        $startsAt = CarriedStart::on($into, $source, $item->getStartsAt());

        return new EarlierItem(
            $item->getId()->toRfc4122(),
            $item->getTitle(),
            $startsAt,
            $item->getLengthMinutes(),
            $item->getPlace(),
            $item->getOwnerRole(),
            $item->isFixedTime(),
            $finished ? RecordedLength::minutes($item, $source) : null,
            match (true) {
                !ScheduleRules::fits($into, $startsAt) => RunningOrderProposer::OUTSIDE,
                !ScheduleRules::withinLimits($item->getTitle(), $item->getLengthMinutes(), $item->getPlace(), null, $item->getOwnerRole()) => RunningOrderProposer::LIMITS,
                default => null,
            },
        );
    }
}
