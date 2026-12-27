<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Invitations;

use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Enum\RecordedDeletionKind;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** Whatever state the backup holds it in: one taken before a decline or a withdrawal has it still pending (sc-206888). */
final readonly class ErasedInvitationReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private Connection $connection,
        private InvitationMailEraser $invitationMailEraser,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::Invitation === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $erased = Type\int()->coerce($this->connection->executeStatement(
            'DELETE FROM invitations WHERE id IN (:ids)',
            ['ids' => $deletion->subjectIds],
            ['ids' => ArrayParameterType::STRING],
        ));
        $this->invitationMailEraser->eraseOrphaned();

        return $erased;
    }
}
