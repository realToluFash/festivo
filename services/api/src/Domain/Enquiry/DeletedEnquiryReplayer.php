<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Deletion\Interfaces\DeletionReplayerInterface;
use App\Deletion\Model\RecordedDeletion;
use App\Domain\Enquiry\Consultation\ConsultationEditor;
use App\Entity\Enquiry;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\RecordedDeletionKind;
use Doctrine\ORM\EntityManagerInterface;

/** An enquiry gone again for good, with its notes; no deleted enquiry is ever put back (sc-31235). */
final readonly class DeletedEnquiryReplayer implements DeletionReplayerInterface
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ConsultationEditor $consultationEditor,
        private Auditor $auditor,
    ) {
    }

    public function replays(RecordedDeletionKind $kind): bool
    {
        return RecordedDeletionKind::Enquiry === $kind;
    }

    public function replay(RecordedDeletion $deletion): int
    {
        $by = null === $deletion->deletedBy ? null : $this->entityManager->find(User::class, $deletion->deletedBy);
        $replayed = 0;

        foreach ($this->entityManager->getRepository(Enquiry::class)->findBy(['id' => $deletion->subjectIds]) as $enquiry) {
            $this->auditor->record(EnquiryEditor::DELETED, 'Enquiry', $enquiry->getId(), null === $by ? Actor::System : Actor::User, $by?->getId(), $by?->getName(), occurredAt: $deletion->happenedAt);
            $this->consultationEditor->deleteWith($enquiry);
            $this->entityManager->remove($enquiry);
            ++$replayed;
        }

        return $replayed;
    }
}
