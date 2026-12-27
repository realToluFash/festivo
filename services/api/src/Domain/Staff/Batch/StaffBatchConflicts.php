<?php

declare(strict_types=1);

namespace App\Domain\Staff\Batch;

use App\Domain\Staff\Model\BatchPerson;
use App\Entity\StaffJob;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use Psl\Iter;
use Psl\Vec;

/** What the event as it now stands refuses of a batch (sc-209812). A shift or job of another event reads as removed, and a shift over its places is named once with how many asked for it. */
final readonly class StaffBatchConflicts
{
    /**
     * @param list<array{row: int, problem: 'job_gone'|'shift_gone'|'shift_job'|'number_shared', sharedWith?: list<string>}> $rows   each person by their place in the batch, from 0
     * @param list<array{shift: string, asked: int, open: int}>                                                              $places
     */
    private function __construct(
        public array $rows,
        public array $places,
    ) {
    }

    /**
     * @param list<BatchPerson>         $people
     * @param array<string, StaffJob>   $jobs   by id
     * @param array<string, StaffShift> $shifts by id
     * @param list<StaffMember>         $roster
     */
    public static function of(array $people, array $jobs, array $shifts, array $roster): self
    {
        $onRoster = [];
        $inBatch = [];
        $asked = [];
        $rows = [];

        foreach ($roster as $entry) {
            $mobile = $entry->getMobile();

            if (null !== $mobile) {
                $onRoster[$mobile][] = $entry->getId()->toRfc4122();
            }
        }

        foreach ($people as $person) {
            if (null !== $person->details->mobile) {
                $inBatch[$person->details->mobile] = ($inBatch[$person->details->mobile] ?? 0) + 1;
            }
        }

        foreach ($people as $row => $person) {
            $shift = null === $person->shift ? null : $shifts[$person->shift] ?? null;

            if (null !== $person->job && !isset($jobs[$person->job])) {
                $rows[] = ['row' => $row, 'problem' => 'job_gone'];
            } elseif (null !== $person->shift && null === $shift) {
                $rows[] = ['row' => $row, 'problem' => 'shift_gone'];
            } elseif (null !== $shift && null !== $person->job && $shift->getJob() !== $jobs[$person->job]) {
                $rows[] = ['row' => $row, 'problem' => 'shift_job'];
            } elseif (null !== $person->shift) {
                $asked[$person->shift] = ($asked[$person->shift] ?? 0) + 1;
            }

            $mobile = $person->details->mobile;

            if (null === $mobile) {
                continue;
            }

            $unconfirmed = Vec\filter($onRoster[$mobile] ?? [], static fn (string $id): bool => !Iter\contains($person->sharedWith, $id));

            if ([] !== $unconfirmed || (($inBatch[$mobile] ?? 0) > 1 && !$person->allowShared)) {
                $rows[] = ['row' => $row, 'problem' => 'number_shared', 'sharedWith' => $unconfirmed];
            }
        }

        $places = [];

        foreach ($asked as $id => $count) {
            $open = $shifts[$id]->getNeeded() - Iter\count($shifts[$id]->getPeople());

            if ($count > $open) {
                $places[] = ['shift' => $id, 'asked' => $count, 'open' => $open];
            }
        }

        return new self($rows, $places);
    }

    public function isEmpty(): bool
    {
        return [] === $this->rows && [] === $this->places;
    }
}
