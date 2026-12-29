<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\EventGate;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\User;
use App\Locale\FormerMember;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

final readonly class GuestPageWriting
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    public static function allowed(Guest $guest, DateTimeImmutable $now): bool
    {
        $event = $guest->getEvent();

        return $event->guestsCanWrite()
            && null === $guest->getPageWritingStoppedAt()
            && null === EventGate::hostMessagesClosed($event, $now);
    }

    /** @return array{at: string, by: string, byYou: bool}|null */
    public static function stopOf(Guest $guest, User $reader, FormerMember $formerMember): ?array
    {
        $at = $guest->getPageWritingStoppedAt();
        $by = $guest->getPageWritingStoppedBy();

        return null === $at || null === $by ? null : [
            'at' => $at->format(\DATE_ATOM),
            'by' => $formerMember->named($by) ?? '',
            'byYou' => $reader->getId()->equals($guest->getPageWritingStoppedById()),
        ];
    }

    public function setForEvent(Event $event, bool $enabled): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $enabled): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $event->setGuestsCanWrite($enabled);
        });
    }

    public function setForGuest(Guest $guest, User $user, bool $stopped): void
    {
        $this->entityManager->wrapInTransaction(function () use ($guest, $user, $stopped): void {
            $this->entityManager->refresh($guest->getEvent(), LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($guest);
            if (!$stopped) {
                $guest->allowPageWriting();
            } elseif (null === $guest->getPageWritingStoppedAt()) {
                $guest->stopPageWriting($user, $this->clock->now());
            }
        });
    }
}
