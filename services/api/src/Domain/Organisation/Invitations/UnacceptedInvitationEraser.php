<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Invitations;

use App\Deletion\DeletionRecorder;
use App\Deletion\Interfaces\PurgedRowRemoverInterface;
use App\Enum\InvitationStatus;
use App\Enum\RecordedDeletionKind;
use DateInterval;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** UK GDPR Art. 5(1)(e) on an invitation nobody accepted (sc-206888). Never audited: an audit entry would keep the address it erases. */
final readonly class UnacceptedInvitationEraser implements PurgedRowRemoverInterface
{
    /** The limit is 30 days and the job runs once a day: two days short of it, so one failed night still leaves a run in time. */
    public const string KEPT_FOR = 'P28D';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private DeletionRecorder $deletionRecorder,
        private InvitationMailEraser $invitationMailEraser,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many were erased, those a purged organisation left behind among them */
    public function eraseDue(): int
    {
        return $this->entityManager->wrapInTransaction(function (): int {
            $now = $this->clock->now();
            $ids = Type\vec(Type\string())->coerce($this->entityManager->getConnection()->fetchFirstColumn(
                <<<'SQL'
                    DELETE FROM invitations
                    WHERE  status <> :accepted
                      AND  (organisation_id IS NULL
                            OR CASE status
                                 WHEN :declined THEN COALESCE(declined_at, expires_at)
                                 WHEN :revoked THEN COALESCE(revoked_at, expires_at)
                                 ELSE expires_at
                               END <= :cutoff)
                    RETURNING id
                    SQL,
                [
                    'accepted' => InvitationStatus::Accepted->value,
                    'declined' => InvitationStatus::Declined->value,
                    'revoked' => InvitationStatus::Revoked->value,
                    'cutoff' => $now->sub(new DateInterval(self::KEPT_FOR)),
                ],
                ['cutoff' => Types::DATETIME_IMMUTABLE],
            ));

            $this->invitationMailEraser->eraseOrphaned();

            if ([] !== $ids) {
                $this->deletionRecorder->deleted(RecordedDeletionKind::Invitation, Vec\map($ids, Uuid::fromString(...)), $now, null);
            }

            return Iter\count($ids);
        });
    }

    public function remove(): void
    {
        $this->eraseDue();
    }
}
