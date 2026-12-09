<?php

declare(strict_types=1);

namespace App\AI\Reference;

use App\Entity\AssistantGuestReference;
use App\Entity\User;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Opens the reference book of one person's conversation; a turn with no `sessionId` is a conversation of one turn, whose references are kept nowhere (sc-3984). */
final readonly class GuestReferences
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function open(User $user, Uuid $organisationId, ?string $sessionId): ReferenceBook
    {
        $draw = \random_int(...);

        if (null === $sessionId) {
            return new ReferenceBook([], static fn (string $reference): string => $reference, $draw);
        }

        return new ReferenceBook(
            $this->entityManager->getRepository(AssistantGuestReference::class)->findBy(['userId' => $user->getId(), 'sessionId' => $sessionId]),
            fn (string $reference, Uuid $guestId, Uuid $eventId): ?string => $this->keep($user, $organisationId, $sessionId, $reference, $guestId, $eventId),
            $draw,
        );
    }

    /** Two turns of one conversation sent together can each draw for the same guest: the first kept wins, and the other turn takes its reference (sc-3984). */
    private function keep(User $user, Uuid $organisationId, string $sessionId, string $reference, Uuid $guestId, Uuid $eventId): ?string
    {
        $kept = $this->connection->executeStatement(
            'INSERT INTO assistant_guest_references (id, user_id, session_id, reference, guest_id, event_id, organisation_id, created_at) VALUES (:id, :user, :session, :reference, :guest, :event, :organisation, :createdAt) ON CONFLICT DO NOTHING',
            [
                'id' => Uuid::v7()->toRfc4122(),
                'user' => $user->getId()->toRfc4122(),
                'session' => $sessionId,
                'reference' => $reference,
                'guest' => $guestId->toRfc4122(),
                'event' => $eventId->toRfc4122(),
                'organisation' => $organisationId->toRfc4122(),
                'createdAt' => $this->clock->now()->format('Y-m-d H:i:s'),
            ],
        );

        if (1 === $kept) {
            return $reference;
        }

        $held = $this->connection->fetchOne(
            'SELECT reference FROM assistant_guest_references WHERE user_id = :user AND session_id = :session AND guest_id = :guest',
            ['user' => $user->getId()->toRfc4122(), 'session' => $sessionId, 'guest' => $guestId->toRfc4122()],
        );

        return Type\nullable(Type\string())->coerce(false === $held ? null : $held);
    }
}
