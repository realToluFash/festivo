<?php

declare(strict_types=1);

namespace App\Domain\Staff\Batch;

use App\Audit\Auditor;
use App\Domain\Staff\Http\StaffSerialiser;
use App\Domain\Staff\Model\BatchPerson;
use App\Domain\Staff\RosterMemberMatch;
use App\Domain\Staff\StaffPlan;
use App\Domain\Staff\StaffRoster;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffBatch;
use App\Entity\StaffJob;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\StaffSource;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\StaffBatchRepository;
use App\Repository\StaffJobRepository;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Everyone in a reviewed list, or nobody (sc-209812), under the event's lock, which every roster and shift change takes: places counted here cannot be filled before the commit. Nobody is told. */
final readonly class StaffBatchAdder
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffBatchRepository $staffBatchRepository,
        private StaffMemberRepository $staffMemberRepository,
        private StaffJobRepository $staffJobRepository,
        private StaffShiftRepository $staffShiftRepository,
        private RosterMemberMatch $rosterMemberMatch,
        private StaffPlan $staffPlan,
        private StaffSerialiser $staffSerialiser,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Refused 409 `staff_batch_changed` with each conflict and the event's roster and plan as they now stand. The same key and people within 24 hours answer as they did, adding nobody.
     *
     * @param non-empty-list<BatchPerson> $people
     *
     * @return int how many were added
     */
    public function add(Event $event, array $people, User $by, IdempotencyKey $sent): int
    {
        [$added, $fresh] = $this->entityManager->wrapInTransaction(function () use ($event, $people, $by, $sent): array {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $earlier = $this->earlier($event, $by, $sent);

            if (null !== $earlier) {
                return [$earlier->getAdded(), false];
            }

            $jobs = Dict\reindex($this->staffJobRepository->findOnEvent($event), static fn (StaffJob $job): string => $job->getId()->toRfc4122());
            $shifts = Dict\reindex($this->staffShiftRepository->findOnEvent($event), static fn (StaffShift $shift): string => $shift->getId()->toRfc4122());
            $this->refuse($event, StaffBatchConflicts::of($people, $jobs, $shifts, $this->staffMemberRepository->findOnEvent($event)));
            $placed = [];

            foreach ($people as $person) {
                $entry = $this->enter($event, $person, null === $person->job ? null : $jobs[$person->job], $by);

                if (null !== $person->shift) {
                    $placed[$person->shift][] = $entry;
                }
            }

            foreach ($placed as $shift => $entries) {
                $this->staffPlan->placeWithin($shifts[$shift], $entries, $by);
            }

            $count = Iter\count($people);
            $this->entityManager->persist(new StaffBatch($event, $by, $sent->key, $sent->fingerprint, $count, $this->clock->now()));
            $this->entityManager->flush();

            return [$count, true];
        });

        if ($fresh) {
            $this->staffRosterPublisher->publish($event);
        }

        return $added;
    }

    public function prune(): int
    {
        return (int) $this->entityManager->getConnection()->executeStatement('DELETE FROM staff_batches WHERE added_at < :since', ['since' => $this->keptSince()->format('Y-m-d H:i:s')]);
    }

    public function countPrunable(): int
    {
        return $this->staffBatchRepository->countAddedBefore($this->keptSince());
    }

    private function earlier(Event $event, User $by, IdempotencyKey $sent): ?StaffBatch
    {
        $earlier = $this->staffBatchRepository->findWith($event, $by, $sent->key);

        if (null === $earlier) {
            return null;
        }

        if ($earlier->getAddedAt() < $this->keptSince()) {
            $this->entityManager->remove($earlier);
            $this->entityManager->flush();

            return null;
        }

        if ($earlier->getFingerprint() !== $sent->fingerprint) {
            throw new ApiException(ErrorCode::IdempotencyKeyReused, 'staff.batch_key_reused');
        }

        return $earlier;
    }

    private function refuse(Event $event, StaffBatchConflicts $conflicts): void
    {
        if ($conflicts->isEmpty()) {
            return;
        }

        throw new ApiException(ErrorCode::StaffBatchChanged, 'staff.batch_changed', members: [
            'rows' => $conflicts->rows,
            'places' => $conflicts->places,
            'roster' => $this->staffSerialiser->list($event),
        ]);
    }

    private function enter(Event $event, BatchPerson $person, ?StaffJob $job, User $by): StaffMember
    {
        $details = $person->details;
        $entry = new StaffMember($event, $details->fullName, $details->mobile, $details->email, $this->rosterMemberMatch->of($event->getOrganisation(), $details));
        $entry->setJob($job);
        $this->entityManager->persist($entry);
        StaffRoster::recordAdded($this->auditor, $entry, $by, StaffSource::Pasted);

        return $entry;
    }

    private function keptSince(): DateTimeImmutable
    {
        return $this->clock->now()->modify(Str\format('-%d hours', StaffBatch::KEPT_HOURS));
    }
}
