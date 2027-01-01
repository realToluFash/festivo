<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Audit\Auditor;
use App\Doctrine\Interfaces\SoftDeletableInterface;
use App\Entity\Organisation;
use App\Enum\Actor;
use App\Enum\DeletedKind;
use App\Enum\MembershipStatus;
use App\Enum\RecordedDeletionKind;
use App\Enum\SeededRole;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psr\Clock\ClockInterface;
use RuntimeException;
use Symfony\Component\Uid\Uuid;

/** Support's undo: the thing back whole, as it was at the moment of deletion, and never once the window has closed. */
final readonly class Restorer
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private DeletionRecorder $deletionRecorder,
        private ClockInterface $clock,
    ) {
    }

    public function restore(DeletedKind $kind, Uuid $id, string $agent): SoftDeletableInterface
    {
        if ('' === Str\trim($agent)) {
            throw new RuntimeException('Name the support agent restoring it.');
        }

        $deleted = $this->findDeleted($kind, $id);
        $deletedAt = $deleted->getDeletedAt();

        if (null === $deletedAt) {
            throw new RuntimeException(Str\format('That %s is not deleted.', $kind->value));
        }

        if (!RestoreWindow::isOpen($deletedAt, $this->clock->now())) {
            throw new RuntimeException(Str\format('Its restore window closed at %s UTC. It cannot be restored.', RestoreWindow::closesAt($deletedAt)->format('Y-m-d H:i:s')));
        }

        if ($deleted instanceof Organisation && !$this->hasOwner($deleted)) {
            throw new RuntimeException('Every owner of that organisation has deleted their account, so nobody could open it. It cannot be restored.');
        }

        $deleted->setDeletedAt(null);
        $deleted->setDeletedBy(null);
        $this->auditor->record($kind->restored(), $kind->subjectType(), $deleted->getId(), Actor::Agent, null, Str\trim($agent), [
            'deletedAt' => [$deletedAt->format(\DATE_ATOM), null],
        ]);
        $this->deletionRecorder->putBack(RecordedDeletionKind::from($kind->value), [$deleted->getId()], $this->clock->now());
        $this->entityManager->flush();

        return $deleted;
    }

    /** An account being deleted never comes back to one (sc-206806). */
    private function hasOwner(Organisation $organisation): bool
    {
        return false !== $this->entityManager->getConnection()->fetchOne(
            <<<'SQL'
                SELECT 1
                FROM   memberships m
                JOIN   roles r ON r.id = m.role_id AND r.seeded_as = :owner
                JOIN   users u ON u.id = m.user_id AND u.deletion_accepted_at IS NULL
                WHERE  m.organisation_id = :organisation AND m.status = :active
                LIMIT  1
                SQL,
            ['owner' => SeededRole::Owner->value, 'active' => MembershipStatus::Active->value, 'organisation' => $organisation->getId()->toRfc4122()],
        );
    }

    private function findDeleted(DeletedKind $kind, Uuid $id): SoftDeletableInterface
    {
        $filters = $this->entityManager->getFilters();
        $filters->disable('soft_delete');

        try {
            $found = $this->entityManager->find($kind->entity(), $id)
                ?? throw new RuntimeException(Str\format('There is no such %s, or it has been purged.', $kind->value));

            if (!$found instanceof SoftDeletableInterface) {
                throw new LogicException(Str\format('%s is not soft-deletable.', $kind->entity()));
            }

            $container = $kind->container($found);

            if ($container instanceof SoftDeletableInterface && $container->isDeleted()) {
                throw new RuntimeException(Str\format('Its %1$s is deleted. Restore the %1$s first; nothing has changed.', $kind->containerKind()?->value ?? ''));
            }
        } finally {
            $filters->enable('soft_delete');
        }

        return $found;
    }
}
