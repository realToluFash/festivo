<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Deletion;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\EventPhase;
use App\Repository\EventRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use Symfony\Component\Uid\Uuid;

/** Soirely closes an organisation under clause 7.4 of its Terms (sc-156089): an owner's deletion, but for who did it and the email's first line. */
final readonly class OrganisationCloser
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private EventRepository $eventRepository,
        private OrganisationDeleter $organisationDeleter,
        private ClockInterface $clock,
    ) {
    }

    /** @throws RuntimeException naming why it was refused, with nothing changed */
    public function close(string $id, string $agent, string $reason, bool $duringEvent): Organisation
    {
        if (!Uuid::isValid($id)) {
            throw new RuntimeException('That is not an organisation id.');
        }

        $agent = Str\trim($agent);
        $reason = Str\trim($reason);

        if ('' === $agent || '' === $reason) {
            throw new RuntimeException('Name the agent and the reason.');
        }

        $organisation = $this->find(Uuid::fromString($id)) ?? throw new RuntimeException('No organisation has that id.');
        $deletedAt = $organisation->getDeletedAt();

        if (null !== $deletedAt) {
            throw new RuntimeException(Str\format('It was already deleted on %s.', self::inUtc($deletedAt)));
        }

        $happening = $duringEvent ? null : $this->happeningNowIn($organisation);

        if (null !== $happening) {
            throw new RuntimeException(Str\format('%s is happening now, until %s. Add --during-event only for a risk that cannot wait.', $happening->getName(), self::inUtc($happening->getEndsAt())));
        }

        $this->organisationDeleter->close($organisation, $agent, $reason, $duringEvent);

        return $organisation;
    }

    private function find(Uuid $id): ?Organisation
    {
        $filters = $this->entityManager->getFilters();
        $filters->disable('soft_delete');

        try {
            return $this->entityManager->find(Organisation::class, $id);
        } finally {
            $filters->enable('soft_delete');
        }
    }

    /** The last of them to end, so the time given is when none is left. */
    private function happeningNowIn(Organisation $organisation): ?Event
    {
        $now = $this->clock->now();

        return Iter\last(Vec\sort(
            Vec\filter(
                $this->eventRepository->findUnderwayIn($organisation->getId(), $now),
                static fn (Event $event): bool => EventPhase::HappeningNow === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now),
            ),
            static fn (Event $a, Event $b): int => $a->getEndsAt() <=> $b->getEndsAt(),
        ));
    }

    private static function inUtc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s') . ' UTC';
    }
}
