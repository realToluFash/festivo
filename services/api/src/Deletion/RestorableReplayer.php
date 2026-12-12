<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Audit\Auditor;
use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Doctrine\Interfaces\SoftDeletableInterface;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\DeletedKind;
use App\Enum\RecordedDeletionKind;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/** An organisation or an event, deleted again at its original time, so its restore window and its purge are those it had. */
final readonly class RestorableReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return null !== DeletedKind::tryFrom($kind->value);
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $kind = DeletedKind::from($deletion->kind->value);
        $replayed = 0;

        foreach ($deletion->subjectIds as $id) {
            $found = $this->entityManager->find($kind->entity(), Uuid::fromString($id));

            if ($found instanceof SoftDeletableInterface && ($deletion->putBack ? $this->putBack($kind, $found, $deletion) : $this->delete($kind, $found, $deletion))) {
                ++$replayed;
            }
        }

        return $replayed;
    }

    private function delete(DeletedKind $kind, SoftDeletableInterface $found, RecordedDeletion $deletion): bool
    {
        $was = $found->getDeletedAt();

        if ($was?->getTimestamp() === $deletion->happenedAt->getTimestamp()) {
            return false;
        }

        $by = null === $deletion->deletedBy ? null : $this->entityManager->find(User::class, $deletion->deletedBy);
        $found->setDeletedAt($deletion->happenedAt);
        $found->setDeletedBy($deletion->deletedBy);
        $actor = match (true) {
            null !== $by => Actor::User,
            // Only a closure by Soirely is recorded with nobody's id (sc-156089); an id with no account left is the system's.
            null === $deletion->deletedBy => Actor::Agent,
            default => Actor::System,
        };
        $this->auditor->record($kind->deleted(), $kind->subjectType(), $found->getId(), $actor, $by?->getId(), $by?->getName(), [
            'deletedAt' => [$was?->format(\DATE_ATOM), $deletion->happenedAt->format(\DATE_ATOM)],
        ], $deletion->happenedAt);

        return true;
    }

    private function putBack(DeletedKind $kind, SoftDeletableInterface $found, RecordedDeletion $deletion): bool
    {
        $was = $found->getDeletedAt();

        if (null === $was || $was > $deletion->happenedAt) {
            return false;
        }

        $found->setDeletedAt(null);
        $found->setDeletedBy(null);
        $this->auditor->record($kind->restored(), $kind->subjectType(), $found->getId(), changes: ['deletedAt' => [$was->format(\DATE_ATOM), null]], occurredAt: $deletion->happenedAt);

        return true;
    }
}
