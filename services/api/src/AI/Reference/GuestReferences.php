<?php

declare(strict_types=1);

namespace App\AI\Reference;

use App\Entity\AssistantGuestReference;
use App\Entity\User;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Opens the reference book of one person's conversation; a turn with no `sessionId` is a conversation of one turn, whose references are kept nowhere (sc-3984). */
final readonly class GuestReferences
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    public function open(User $user, Uuid $organisationId, ?string $sessionId): ReferenceBook
    {
        $draw = \random_int(...);

        if (null === $sessionId) {
            return new ReferenceBook([], static function (): void {}, $draw);
        }

        return new ReferenceBook(
            $this->entityManager->getRepository(AssistantGuestReference::class)->findBy(['userId' => $user->getId(), 'sessionId' => $sessionId]),
            function (string $reference, Uuid $guestId, Uuid $eventId) use ($user, $organisationId, $sessionId): void {
                $this->entityManager->persist(new AssistantGuestReference($user->getId(), $sessionId, $reference, $guestId, $eventId, $organisationId, $this->clock->now()));
            },
            $draw,
        );
    }
}
