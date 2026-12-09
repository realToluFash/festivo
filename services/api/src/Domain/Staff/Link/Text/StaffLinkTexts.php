<?php

declare(strict_types=1);

namespace App\Domain\Staff\Link\Text;

use App\Audit\Auditor;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Staff\Link\StaffLinks;
use App\Domain\Staff\Link\Text\Model\StaffTextCheck;
use App\Domain\Staff\Link\Text\Model\StaffTextResult;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\StaffLinkStatus;
use App\Http\Exception\ApiException;
use App\Repository\StaffMemberRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Text the link and Text links to {n} (sc-77904): each person's text is queued under their row's lock, so however many presses race nobody is texted twice. */
final readonly class StaffLinkTexts
{
    public const string TEXTED = 'staff.link_texted';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffMemberRepository $staffMemberRepository,
        private StaffLinks $staffLinks,
        private StaffLinkTextStates $staffLinkTextStates,
        private StaffTextQueue $staffTextQueue,
        private StaffTextNight $staffTextNight,
        private StaffTextStops $staffTextStops,
        private UsageMeter $usageMeter,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    public function check(Event $event, ?StaffMember $one): StaffTextCheck
    {
        $now = $this->clock->now();
        $staff = $this->staffMemberRepository->findOnEvent($event);
        $stopped = $this->staffTextStops->among($event, $staff);
        $due = null === $one ? $this->owed($staff, $stopped) : [$this->textable($one, $stopped)];
        $uses = Vec\map($due, $this->staffTextQueue->use(...));
        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), Vec\filter_nulls($uses));
        $quiet = Vec\filter_nulls(Vec\map($due, function (StaffMember $entry) use ($now, $event): ?string {
            $number = $entry->getMobile() ?? '';
            $release = $this->staffTextNight->releaseAt($entry, $number, $now);

            return null === $release ? null : StaffTextNight::theirTime($release, $number, $event->getTimeZone());
        }));

        return new StaffTextCheck(
            people: Iter\count($due),
            noMobile: null === $one ? $this->noMobile($staff) : 0,
            stopped: null === $one ? Iter\count($this->stoppedOwed($staff, $stopped)) : 0,
            messages: Iter\reduce($uses, static fn (int $sum, ?MeteredUse $use): int => $sum + ($use?->quantity ?? 0), 0),
            credits: $forecast->credits,
            creditsAfter: $forecast->creditsAfter,
            waitForCredits: Iter\count(Vec\filter($forecast->covered, static fn (bool $is): bool => !$is)),
            quiet: Iter\count($quiet),
            quietUntil: $quiet[0] ?? null,
        );
    }

    public function textOne(StaffMember $entry, User $by): StaffTextResult
    {
        $event = $entry->getEvent();
        $result = $this->entityManager->wrapInTransaction(function () use ($entry, $by, $event): StaffTextResult {
            $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);
            $this->textable($entry, $this->staffTextStops->among($event, [$entry]));

            if ($this->staffLinks->window($entry)->ended) {
                throw new ApiException(ErrorCode::EventConcluded, $this->translator->trans('staff.link_text_too_late'));
            }

            $use = $this->staffTextQueue->use($entry);
            $covered = null === $use || $this->usageMeter->forecast($event->getOrganisation()->getId(), [$use])->covered[0];
            $result = StaffTextResult::none()->with($this->staffTextQueue->queue($entry, $by, $covered));
            $this->auditor->record(self::TEXTED, 'StaffMember', $entry->getId(), Actor::User, $by->getId(), $by->getName(), ['texts' => [null, 1]]);
            $this->entityManager->flush();

            return $result;
        });

        $this->staffRosterPublisher->publish($event);

        return $result;
    }

    public function textOwed(Event $event, User $by): StaffTextResult
    {
        $staff = $this->staffMemberRepository->findOnEvent($event);
        $stopped = $this->staffTextStops->among($event, $staff);
        $due = $this->owed($staff, $stopped);
        $uses = Vec\map($due, $this->staffTextQueue->use(...));
        $priced = Vec\filter_nulls($uses);
        $covered = StaffTextQueue::covered($uses, [] === $priced ? [] : $this->usageMeter->forecast($event->getOrganisation()->getId(), $priced)->covered);

        $result = StaffTextResult::none();

        foreach ($due as $index => $entry) {
            $result = $result->with($this->entityManager->wrapInTransaction(function () use ($entry, $by, $covered, $index): ?array {
                $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);

                if (!self::owes($entry) || $this->staffLinkTextStates->pending($entry) || $this->staffLinks->window($entry)->ended) {
                    return null;
                }

                $outcome = $this->staffTextQueue->queue($entry, $by, $covered[$index]);
                $this->entityManager->flush();

                return $outcome;
            }));
        }

        $texted = $result->sending + $result->held + $result->waits;

        if ($texted > 0) {
            $this->auditor->record(self::TEXTED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['texts' => [null, $texted]]);
            $this->entityManager->flush();
        }

        $this->staffRosterPublisher->publish($event);

        return $result->skipping($this->noMobile($staff), Iter\count($this->stoppedOwed($staff, $stopped)));
    }

    /** @param array<string, true> $stopped */
    private function textable(StaffMember $entry, array $stopped): StaffMember
    {
        $refusal = match (true) {
            null === $entry->getMobile() || null !== $entry->getContactsErasedAt() => 'staff.link_needs_mobile',
            isset($stopped[$entry->getId()->toRfc4122()]) => 'staff.link_text_stopped',
            $this->staffLinkTextStates->pending($entry) => 'staff.link_text_pending',
            default => null,
        };

        return null === $refusal ? $entry : throw new ApiException(ErrorCode::Conflict, $this->translator->trans($refusal));
    }

    /**
     * @param list<StaffMember>   $staff
     * @param array<string, true> $stopped
     *
     * @return list<StaffMember>
     */
    private function owed(array $staff, array $stopped): array
    {
        $pending = $this->staffLinkTextStates->pendingAmong($staff);

        return Vec\values(Vec\filter($staff, fn (StaffMember $entry): bool => self::owes($entry)
            && !isset($stopped[$entry->getId()->toRfc4122()])
            && !isset($pending[$entry->getId()->toRfc4122()])
            && !$this->staffLinks->window($entry)->ended));
    }

    private static function owes(StaffMember $entry): bool
    {
        return null !== $entry->getMobile() && null === $entry->getContactsErasedAt() && !$entry->getLinkStatus()->delivered();
    }

    /** @param list<StaffMember> $staff */
    private function noMobile(array $staff): int
    {
        return Iter\count(Vec\filter($staff, static fn (StaffMember $entry): bool => null === $entry->getMobile() && null === $entry->getContactsErasedAt() && StaffLinkStatus::None === $entry->getLinkStatus()));
    }

    /**
     * @param list<StaffMember>   $staff
     * @param array<string, true> $stopped
     *
     * @return list<StaffMember>
     */
    private function stoppedOwed(array $staff, array $stopped): array
    {
        return Vec\values(Vec\filter($staff, static fn (StaffMember $entry): bool => self::owes($entry) && isset($stopped[$entry->getId()->toRfc4122()])));
    }
}
