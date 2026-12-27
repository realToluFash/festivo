<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Retention;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\PlanFeatures;
use App\Domain\Guest\TheirData\GuestErasures;
use App\Domain\Organisation\Interfaces\EnterpriseSettingInterface;
use App\Domain\Organisation\Members\OwnerCheck;
use App\Domain\Organisation\Retention\Model\RunEvent;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Entity\Event;
use App\Entity\GuestDataHold;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\PlanFeature;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use App\Repository\GuestDataHoldRepository;
use App\Repository\GuestDataRetentionRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\TrialRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Delete guest data after an event (sc-30194): each run erases exactly the events its notice named, less any held since. Until an organisation is first on Enterprise its runs erase at the fixed period, and nothing can be held (sc-150569); a staff trial is not being on Enterprise (sc-165328). A fixed run also erases staffing (sc-206777), who did what during service (sc-207713) and who recorded arrivals at the door (sc-210692), each event only of what its notice named. */
final readonly class GuestDataRetentions implements EnterpriseSettingInterface
{
    public const string SUBJECT = 'Organisation';

    public const string PERIOD_CHANGED = 'guest_data.period_changed';

    public const string HELD = 'guest_data.held';

    public const string RELEASED = 'guest_data.released';

    public const string RAN = 'guest_data.ran';

    public function __construct(
        private GuestDataRetentionRepository $guestDataRetentionRepository,
        private GuestDataHoldRepository $guestDataHoldRepository,
        private RunEvents $runEvents,
        private RetentionNoticeMailer $retentionNoticeMailer,
        private GuestErasures $guestErasures,
        private StaffingEraser $staffingEraser,
        private OwnerCheck $ownerCheck,
        private Entitlements $entitlements,
        private PlanFeatures $planFeatures,
        private SubscriptionRepository $subscriptionRepository,
        private TrialRepository $trialRepository,
        private Catalogue $catalogue,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    public function feature(): PlanFeature
    {
        return PlanFeature::GuestDataDeletion;
    }

    /** A period, or an event held back: either is kept as configured when the organisation leaves Enterprise. */
    public function isConfigured(Organisation $organisation): bool
    {
        return null !== $this->guestDataRetentionRepository->findFor($organisation)?->getPeriodDays()
            || [] !== $this->guestDataHoldRepository->findIn($organisation);
    }

    /** Its plan already erases its guests at the fixed period, so there is nothing to lift. */
    public function canBeOverridden(Organisation $organisation): bool
    {
        return !$this->hasFixedPeriod($organisation);
    }

    public function unlocked(Organisation $organisation): bool
    {
        return $this->entitlements->of($organisation->getId())->unlocksSetting(PlanFeature::GuestDataDeletion);
    }

    public function retentionOf(Organisation $organisation): ?GuestDataRetention
    {
        return $this->guestDataRetentionRepository->findFor($organisation);
    }

    /** Never on Enterprise: one created since the fixed period shipped has it before its retention is written. Only a plan change ends it, never a support override (sc-147454). */
    public function hasFixedPeriod(Organisation $organisation): bool
    {
        return $this->retentionOf($organisation)?->hasFixedPeriod() ?? !$this->onEnterprise($organisation);
    }

    /** The plan change or contract that puts it on Enterprise, never a trial: the fixed period ends for good, and its next run is cancelled. */
    public function joinedEnterprise(Organisation $organisation): void
    {
        $this->retentionFor($organisation)->joinedEnterprise();
    }

    /** The first run turning it on, or changing the period, now would make: its instant, and its events for each period. @return array{DateTimeImmutable, array<int, list<RunEvent>>} */
    public function firstRuns(Organisation $organisation): array
    {
        $runAt = $this->runAfter($this->clock->now());
        $events = [];

        foreach (GuestDataRetention::PERIODS as $days) {
            $events[$days] = $this->runEvents->of($organisation, $days, $runAt, false);
        }

        return [$runAt, $events];
    }

    /** @return list<RunEvent> the next run's events, less any held since its notice */
    public function nextRunEvents(GuestDataRetention $retention): array
    {
        return null === $retention->getRunAt() ? [] : $this->runEvents->named($retention);
    }

    /** @return list<RunEvent> what the run after a fixed one with no events would take as things stand, no notice of it sent yet (sc-206777) */
    public function projectedEvents(GuestDataRetention $retention, DateTimeImmutable $runAt): array
    {
        return $retention->hasFixedPeriod() ? $this->runEvents->of($retention->getOrganisation(), GuestDataRetention::FIXED_DAYS, $runAt, true) : [];
    }

    /** @return list<GuestDataHold> */
    public function holds(Organisation $organisation): array
    {
        return $this->guestDataHoldRepository->findIn($organisation);
    }

    /** Refused `owner_required` to anyone but an Owner. Off cancels the next run; a period sends the first run's notice now when that run has events, and replaces any run already noticed. */
    public function setPeriod(Organisation $organisation, User $by, ?int $days): void
    {
        $this->requireControls($organisation);
        $this->ownerCheck->require($organisation, $by, 'guest_data.owner_required');

        if (null !== $days && !Iter\contains(GuestDataRetention::PERIODS, $days)) {
            throw ApiException::validation([[
                'propertyPath' => 'periodDays',
                'message' => $this->translator->trans('guest_data.period_unknown'),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $days): void {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $retention = $this->retentionFor($organisation);
            $was = $retention->getPeriodDays();

            if ($was === $days) {
                return;
            }

            $retention->setPeriod($days);
            $noticed = null === $days ? null : $this->schedule($retention, $this->clock->now());
            $this->auditor->record(self::PERIOD_CHANGED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), ['periodDays' => [$was, $days]]);
            $this->entityManager->flush();
            $this->notice($organisation, $noticed);
        });
    }

    /** An Owner or an Admin, from the next run's events: a blank reason, or one over 500 characters once trimmed, holds nothing (422 on `reason`). */
    public function hold(Organisation $organisation, User $by, string $eventId, string $typed): void
    {
        $this->requireControls($organisation);
        $reason = Str\trim($typed);

        if ('' === $reason || VisibleText::tooLong($reason, GuestDataHold::REASON_MOST)) {
            throw ApiException::validation([[
                'propertyPath' => 'reason',
                'message' => '' === $reason
                    ? $this->translator->trans('guest_data.reason_blank')
                    : $this->translator->trans('guest_data.reason_long', ['{count}' => GuestDataHold::REASON_MOST]),
                'code' => ErrorCode::ValidationFailed->value,
            ]]);
        }

        $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $eventId, $reason): void {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $retention = $this->guestDataRetentionRepository->findFor($organisation);
            $named = null === $retention ? [] : Vec\map($this->nextRunEvents($retention), static fn (RunEvent $event): string => $event->id);

            if (!Iter\contains($named, $eventId)) {
                throw ApiException::notFound('guest_data.not_in_next_run');
            }

            $event = $this->event($eventId);
            $this->entityManager->persist(new GuestDataHold($event, $by, $this->clock->now(), $reason));
            $this->auditor->record(self::HELD, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
                'eventId' => [null, $eventId],
                'event' => [null, $event->getName()],
                'reason' => [null, $reason],
            ]);
            $this->entityManager->flush();
        });
    }

    /** An Owner or an Admin, also while it is Off: the event is named in the next notice and erased in that run. */
    public function release(Organisation $organisation, User $by, string $eventId): void
    {
        $this->requireControls($organisation);
        $this->entityManager->wrapInTransaction(function () use ($organisation, $by, $eventId): void {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $hold = Uuid::isValid($eventId) ? $this->guestDataHoldRepository->findOf($this->event($eventId)) : null;

            if (null === $hold || $hold->getEvent()->getOrganisation()->getId()->toRfc4122() !== $organisation->getId()->toRfc4122()) {
                throw ApiException::notFound('guest_data.not_held');
            }

            $this->auditor->record(self::RELEASED, self::SUBJECT, $organisation->getId(), Actor::User, $by->getId(), $by->getName(), [
                'eventId' => [$eventId, null],
                'event' => [$hold->getEvent()->getName(), null],
                'reason' => [$hold->getReason(), null],
            ]);
            $this->entityManager->remove($hold);
            $this->entityManager->flush();
        });
    }

    /** A plan change that switches it off (sc-581): the period and the holds are kept, the next run is cancelled, and the day is shown. */
    public function leftEnterprise(Organisation $organisation, DateTimeImmutable $at): void
    {
        $this->retentionFor($organisation)->leftEnterprise($at);
    }

    /** Run every minute: each run whose instant has come erases what its notice named and notices the next; a period back on Enterprise, or a fixed one, with no run starts again as turning it on does. @return int how many runs ran */
    public function runDue(): int
    {
        $this->startNewOrganisations();
        $ran = 0;

        foreach ($this->guestDataRetentionRepository->findDueOrUnscheduled($this->clock->now()) as $retention) {
            if (!$retention->hasFixedPeriod() && !$this->unlocked($retention->getOrganisation())) {
                continue;
            }

            $runAt = $retention->getRunAt();

            if (null === $runAt) {
                $this->restart($retention);
                continue;
            }

            $this->runOn($retention, $runAt);
            ++$ran;
        }

        return $ran;
    }

    /** An organisation created since the fixed period shipped: its first run is a week after it was created, naming no events, so it sends no notice. */
    private function startNewOrganisations(): void
    {
        foreach ($this->guestDataRetentionRepository->findOrganisationsWithout() as $organisation) {
            $this->entityManager->wrapInTransaction(function () use ($organisation): void {
                $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);

                if (null !== $this->guestDataRetentionRepository->findFor($organisation)) {
                    return;
                }

                $fixed = !$this->onEnterprise($organisation);
                $retention = new GuestDataRetention($organisation, $fixed);

                if ($fixed) {
                    $retention->schedule($this->runAfter($organisation->getCreatedAt()), []);
                }

                $this->entityManager->persist($retention);
                $this->entityManager->flush();
            });
        }
    }

    private function runOn(GuestDataRetention $retention, DateTimeImmutable $runAt): void
    {
        $organisation = $retention->getOrganisation();
        $erased = $this->entityManager->wrapInTransaction(function () use ($retention, $organisation, $runAt): ?array {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($retention);

            if ($retention->getRunAt()?->getTimestamp() !== $runAt->getTimestamp()) {
                return null;
            }

            $guests = $this->runEvents->guestsDue($retention, $runAt);
            $staffing = $this->runEvents->staffingDue($retention, $runAt);
            $service = $this->runEvents->serviceDue($retention, $runAt);
            $door = $this->runEvents->doorDue($retention, $runAt);
            $staff = Vec\unique([...$staffing, ...$service, ...$door]);
            $erased = [] === $guests ? null : $this->guestErasures->closeEvents($organisation, $guests, $runAt);

            if ([] !== $guests || [] !== $staff) {
                $this->auditor->record(self::RAN, self::SUBJECT, $organisation->getId(), changes: [
                    'events' => [null, Vec\unique([...$guests, ...$staff])],
                    'eventCount' => [null, Iter\count(Vec\unique([...$guests, ...$staff]))],
                    'guestCount' => [null, $erased[1] ?? 0],
                    ...[] === $staff ? [] : ['staffingEventCount' => [null, Iter\count($staff)]],
                ], occurredAt: $runAt);
            }

            if ([] !== $staff) {
                $this->entityManager->flush();
                $this->staffingEraser->erase($organisation, $staffing, $service, $door, $runAt);
            }

            $noticed = $this->schedule($retention, $runAt);
            $this->entityManager->flush();
            $this->notice($organisation, $noticed);

            return $erased;
        });

        if (null !== $erased) {
            [$erasure, , $ended] = $erased;
            $this->guestErasures->finish($erasure, $ended);
        }
    }

    private function restart(GuestDataRetention $retention): void
    {
        $organisation = $retention->getOrganisation();
        $this->entityManager->wrapInTransaction(function () use ($retention, $organisation): void {
            $this->entityManager->lock($organisation, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($retention);

            if (null !== $retention->getRunAt() || null === $retention->getRunDays()) {
                return;
            }

            $noticed = $this->schedule($retention, $this->clock->now());
            $this->entityManager->flush();
            $this->notice($organisation, $noticed);
        });
    }

    /** @param array{int, DateTimeImmutable, non-empty-list<RunEvent>, bool}|null $noticed */
    private function notice(Organisation $organisation, ?array $noticed): void
    {
        if (null !== $noticed) {
            $this->retentionNoticeMailer->send($organisation, ...$noticed);
        }
    }

    /** @return array{int, DateTimeImmutable, non-empty-list<RunEvent>, bool}|null what the notice sent at `$noticeAt` names and whether an event can be held back, or null for a run with no events, which sends none */
    private function schedule(GuestDataRetention $retention, DateTimeImmutable $noticeAt): ?array
    {
        $days = $retention->getRunDays();

        if (null === $days) {
            $retention->cancelRun();

            return null;
        }

        $runAt = $this->runAfter($noticeAt);
        $events = $this->runEvents->of($retention->getOrganisation(), $days, $runAt, $retention->hasFixedPeriod());
        $retention->schedule(
            $runAt,
            self::ids(Vec\filter($events, static fn (RunEvent $event): bool => $event->guests)),
            self::ids(Vec\filter($events, static fn (RunEvent $event): bool => $event->staffing)),
            self::ids(Vec\filter($events, static fn (RunEvent $event): bool => $event->service)),
            self::ids(Vec\filter($events, static fn (RunEvent $event): bool => $event->door)),
        );

        return [] === $events ? null : [$days, $runAt, $events, !$retention->hasFixedPeriod()];
    }

    /**
     * @param list<RunEvent> $events
     *
     * @return list<string>
     */
    private static function ids(array $events): array
    {
        return Vec\map($events, static fn (RunEvent $event): string => $event->id);
    }

    /** The run a notice sent at `$noticeAt` announces: a release is named in the next run's notice and erased in the one after. */
    public function runAfter(DateTimeImmutable $noticeAt): DateTimeImmutable
    {
        return $noticeAt->add(new DateInterval(GuestDataRetention::NOTICE));
    }

    /** The retention of an organisation whose fixed period has ended, or that is on Enterprise and has none yet. */
    private function retentionFor(Organisation $organisation): GuestDataRetention
    {
        $retention = $this->guestDataRetentionRepository->findFor($organisation);

        if (null === $retention) {
            $retention = new GuestDataRetention($organisation, false);
            $this->entityManager->persist($retention);
        }

        return $retention;
    }

    /** The subscription's own plan, which a support override does not change, and not by a trial (sc-165328). */
    private function onEnterprise(Organisation $organisation): bool
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());

        return $this->catalogue->soldTo($subscription)->plan($subscription->getPlan())->unlocksSetting(PlanFeature::GuestDataDeletion)
            && null === $this->trialRepository->findRunningOf($organisation->getId());
    }

    private function requireControls(Organisation $organisation): void
    {
        if ($this->hasFixedPeriod($organisation) || !$this->unlocked($organisation)) {
            $feature = $this->feature();

            throw ApiException::planRequired($feature, $this->planFeatures->availableOn($organisation->getId(), $feature));
        }
    }

    private function event(string $id): Event
    {
        return $this->entityManager->find(Event::class, $id) ?? throw ApiException::notFound('guest_data.not_in_next_run');
    }
}
