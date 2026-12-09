<?php

declare(strict_types=1);

namespace App\Domain\Staff\Briefing;

use App\Audit\Auditor;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Staff\Link\StaffLinks;
use App\Domain\Staff\Link\Text\Model\StaffTextCheck;
use App\Domain\Staff\Link\Text\Model\StaffTextResult;
use App\Domain\Staff\Link\Text\StaffLinkTextStates;
use App\Domain\Staff\Link\Text\StaffTextNight;
use App\Domain\Staff\Link\Text\StaffTextQueue;
use App\Domain\Staff\Link\Text\StaffTextStops;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\Event;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Repository\StaffMemberRepository;
use App\Repository\StaffShiftRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Each text is queued under its row's lock, so however many presses race nobody is texted twice. */
final readonly class BriefingTexts
{
    public const string TEXTED = 'staff.briefing_texted';

    public const string UNSENT = 'unsent';

    public const string CHANGED = 'changed';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private StaffMemberRepository $staffMemberRepository,
        private StaffShiftRepository $staffShiftRepository,
        private BriefingTracker $briefingTracker,
        private Briefings $briefings,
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

    /** @param self::UNSENT|self::CHANGED|StaffMember $scope a person for Send again */
    public function check(Event $event, string|StaffMember $scope): StaffTextCheck
    {
        $this->briefings->refuseOnceFinished($event);
        $now = $this->clock->now();
        [$due, $noMobile, $stopped] = $this->due($event, $scope);
        $uses = Vec\map($due, fn (StaffMember $entry): ?MeteredUse => $this->staffTextQueue->use($entry, true));
        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), Vec\filter_nulls($uses));
        $covered = StaffTextQueue::covered($uses, $forecast->covered);
        $quiet = [];

        foreach ($due as $index => $entry) {
            $number = $entry->getMobile() ?? '';
            $release = $covered[$index] ? $this->staffTextNight->releaseAt($entry, $number, $now) : null;

            if (null !== $release) {
                $quiet[] = StaffTextNight::theirTime($release, $number, $event->getTimeZone());
            }
        }

        return new StaffTextCheck(
            people: Iter\count($due),
            noMobile: $noMobile,
            stopped: $stopped,
            messages: Iter\reduce($uses, static fn (int $sum, ?MeteredUse $use): int => $sum + ($use?->quantity ?? 0), 0),
            credits: $forecast->credits,
            creditsAfter: $forecast->creditsAfter,
            waitForCredits: Iter\count(Vec\filter($covered, static fn (bool $is): bool => !$is)),
            quiet: Iter\count($quiet),
            quietUntil: $quiet[0] ?? null,
        );
    }

    /**
     * @param self::UNSENT|self::CHANGED|StaffMember $scope a person for Send again
     *
     * @return array{result: StaffTextResult, held: list<StaffMember>}
     */
    public function send(Event $event, string|StaffMember $scope, User $by): array
    {
        $this->briefings->refuseOnceFinished($event);
        [$due, $noMobile, $stopped] = $this->due($event, $scope);
        $uses = Vec\map($due, fn (StaffMember $entry): ?MeteredUse => $this->staffTextQueue->use($entry, true));
        $priced = Vec\filter_nulls($uses);
        $covered = StaffTextQueue::covered($uses, [] === $priced ? [] : $this->usageMeter->forecast($event->getOrganisation()->getId(), $priced)->covered);
        $wanted = self::UNSENT === $scope ? 'none' : self::CHANGED;
        $result = StaffTextResult::none();
        $held = [];

        foreach ($due as $index => $entry) {
            $outcome = $this->entityManager->wrapInTransaction(function () use ($entry, $by, $covered, $index, $wanted): ?array {
                $this->entityManager->refresh($entry, LockMode::PESSIMISTIC_WRITE);

                if ($wanted !== $this->briefingTracker->stateOf($entry) || $this->staffLinkTextStates->pending($entry)) {
                    return null;
                }

                $outcome = $this->staffTextQueue->queue($entry, $by, $covered[$index], true);
                $this->entityManager->flush();

                return $outcome;
            });

            $result = $result->with($outcome);

            if ('held' === ($outcome[0] ?? null)) {
                $held[] = $entry;
            }
        }

        $texted = $result->sending + $result->held + $result->waits;

        if ($texted > 0) {
            $this->auditor->record(self::TEXTED, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), ['texts' => [null, $texted]]);
            $this->entityManager->flush();
        }

        $this->staffRosterPublisher->publish($event);

        return ['result' => $result->skipping($noMobile, $stopped), 'held' => $held];
    }

    /**
     * @param self::UNSENT|self::CHANGED|StaffMember $scope
     *
     * @return array{0: list<StaffMember>, 1: int, 2: int} who it texts, and how many in its scope it passes by with no mobile number or with texts stopped
     */
    private function due(Event $event, string|StaffMember $scope): array
    {
        $staff = $scope instanceof StaffMember ? [$scope] : $this->staffMemberRepository->findOnEvent($event);
        $wanted = self::UNSENT === $scope ? 'none' : self::CHANGED;
        $inScope = Vec\values(Vec\filter($staff, fn (StaffMember $entry): bool => null === $entry->getContactsErasedAt()
            && [] !== $this->staffShiftRepository->findOfPerson($entry)
            && $wanted === $this->briefingTracker->stateOf($entry)));
        $stopped = $this->staffTextStops->among($event, $inScope);
        $pending = $this->staffLinkTextStates->pendingAmong($inScope);
        $due = Vec\values(Vec\filter($inScope, fn (StaffMember $entry): bool => null !== $entry->getMobile()
            && !isset($stopped[$entry->getId()->toRfc4122()])
            && !isset($pending[$entry->getId()->toRfc4122()])
            && !$this->staffLinks->window($entry)->ended));

        if ($scope instanceof StaffMember && [] === $due) {
            throw new ApiException(ErrorCode::Conflict, $this->translator->trans('staff.briefing_text_not_due'));
        }

        return [
            $due,
            Iter\count(Vec\filter($inScope, static fn (StaffMember $entry): bool => null === $entry->getMobile())),
            Iter\count(Vec\filter($inScope, static fn (StaffMember $entry): bool => null !== $entry->getMobile() && isset($stopped[$entry->getId()->toRfc4122()]))),
        ];
    }
}
