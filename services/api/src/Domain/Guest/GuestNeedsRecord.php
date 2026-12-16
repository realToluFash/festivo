<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Audit\Auditor;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Messaging\GuestReplies\GuestReplyRecorder;
use App\Entity\Guest;
use App\Entity\GuestNeed;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\NeedKind;
use App\Repository\GuestNeedRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** A guest's and each companion's needs (sc-3777): codes as GuestNeed rows, each Other's words and the note on the Guest. The audit says "Needs changed" and holds none of them. */
final readonly class GuestNeedsRecord
{
    public const string CHANGED = 'guest.needs_changed';

    public function __construct(
        private GuestNeedRepository $guestNeedRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
        private GuestReplyRecorder $guestReplyRecorder,
    ) {
    }

    /**
     * @param list<Guest> $people
     *
     * @return array<string, GuestNeeds> by the person's id; one with none recorded has GuestNeeds::none()
     */
    public function of(array $people): array
    {
        $rows = Dict\group_by($this->guestNeedRepository->findCodesFor($people), static fn (array $need): string => $need['guest']);

        return Dict\from_entries(Vec\map($people, static function (Guest $person) use ($rows): array {
            $theirs = $rows[$person->getId()->toRfc4122()] ?? [];
            $codes = [];
            $others = [];

            foreach (NeedKind::cases() as $kind) {
                $picked = Vec\map(Vec\filter($theirs, static fn (array $need): bool => $kind === $need['kind']), static fn (array $need): string => $need['code']);
                $codes[$kind->value] = Vec\filter($kind->codes(), static fn (string $code): bool => Iter\contains($picked, $code));
                $others[$kind->value] = $person->getOther($kind);
            }

            return [$person->getId()->toRfc4122(), new GuestNeeds($codes, $others, $person->getNeedsNote())];
        }));
    }

    /** Replaces what the person had and stamps who changed it: `$by` null is the guest on their own page (sc-3778). Nothing is written, and nothing audited, when it is the same. False when nothing changed. Someone not yet written has nothing to read or replace. */
    public function write(Guest $person, GuestNeeds $needs, ?User $by): bool
    {
        $new = $this->entityManager->getUnitOfWork()->isScheduledForInsert($person);

        if (($new ? GuestNeeds::none() : $this->of([$person])[$person->getId()->toRfc4122()])->equals($needs)) {
            return false;
        }

        if (!$new) {
            $this->guestNeedRepository->removeFor($person);
        }

        foreach ($needs->pairs() as [$kind, $code]) {
            $this->entityManager->persist(new GuestNeed($person, $kind, $code));
        }

        foreach (NeedKind::cases() as $kind) {
            $person->setOther($kind, $needs->otherOf($kind));
        }

        $person->setNeedsNote($needs->note);
        $person->needsChanged($this->clock->now(), null === $by);

        if (null === $by) {
            $this->auditor->record(self::CHANGED, 'Guest', $person->getId());
            $this->guestReplyRecorder->needs($person);
        } else {
            $this->auditor->record(self::CHANGED, 'Guest', $person->getId(), Actor::User, $by->getId(), $by->getName());
        }

        return true;
    }
}
