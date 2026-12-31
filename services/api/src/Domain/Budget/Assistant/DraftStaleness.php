<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\AI\InteractionRecorder;
use App\Domain\Budget\BudgetEditor;
use App\Entity\AuditEntry;
use App\Entity\BudgetLine;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\ProposalOutcome;
use App\Http\Exception\ApiException;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A drafted line is refused once any cost was added, changed or removed after its draft, by anyone, except through that same draft (sc-108). The refusal names the costs added since, and the draft is recorded `stale_refused` (sc-3989). */
final readonly class DraftStaleness
{
    private const array CHANGES = [BudgetEditor::ADDED, BudgetEditor::CHANGED, BudgetEditor::REMOVED, BudgetEditor::PUT_BACK];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private InteractionRecorder $interactionRecorder,
    ) {
    }

    public function refuseIfChanged(Event $event, Uuid $proposedIn, DateTimeImmutable $proposedAt, User $by): void
    {
        $since = Type\vec(Type\instance_of(AuditEntry::class))->coerce($this->entityManager->createQueryBuilder()
            ->select('a')
            ->from(AuditEntry::class, 'a')
            ->where('a.eventId = :event')
            ->andWhere('a.action IN (:changes)')
            ->andWhere('a.occurredAt >= :drafted')
            ->andWhere('a.assistantProposedIn IS NULL OR a.assistantProposedIn <> :draft')
            ->setParameter('event', $event->getId(), 'uuid')
            ->setParameter('changes', self::CHANGES)
            ->setParameter('drafted', $proposedAt)
            ->setParameter('draft', $proposedIn, 'uuid')
            ->orderBy('a.occurredAt', 'ASC')
            ->getQuery()
            ->getResult());

        if ([] === $since) {
            return;
        }

        $this->interactionRecorder->resolve($by, $proposedIn, ProposalOutcome::StaleRefused);

        throw new ApiException(ErrorCode::BudgetChangedSinceDraft, 'budget.changed_since_draft', members: [
            'added' => Vec\map(
                Vec\filter($since, static fn (AuditEntry $entry): bool => BudgetEditor::ADDED === $entry->getAction()),
                fn (AuditEntry $entry): array => [
                    'lineId' => $entry->getSubjectId()->toRfc4122(),
                    'label' => $this->entityManager->find(BudgetLine::class, $entry->getSubjectId())?->getLabel() ?? '',
                    'at' => $entry->getOccurredAt()->format(\DATE_ATOM),
                ],
            ),
        ]);
    }
}
