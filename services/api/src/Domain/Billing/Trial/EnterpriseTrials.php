<?php

declare(strict_types=1);

namespace App\Domain\Billing\Trial;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\TrialTerms;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Trial\Mail\TrialMailer;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\CatalogueVersion;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\Trial;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Http\Exception\ApiException;
use App\Repository\SubscriptionRepository;
use App\Repository\TrialRepository;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** Staff give an organisation an Enterprise trial on the `manual` rail with no card, and extend it, as many times as the catalogue allows; at its end the organisation returns to Free with sc-581's switch-off, unless a contract replaced it (sc-147457). */
final readonly class EnterpriseTrials
{
    public const string STARTED = 'organisation.trial_started';
    public const string EXTENDED = 'organisation.trial_extended';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private TrialRepository $trialRepository,
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
        private Catalogue $catalogue,
        private TrialMailer $trialMailer,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /** The terms a trial started now is given: the catalogue in force's. */
    public function terms(): TrialTerms
    {
        return $this->catalogue->inForce()->plan(Plan::Enterprise)->trial
            ?? throw new LogicException('The plans version in force gives Enterprise no trial.');
    }

    /** The terms a running trial keeps: those of the version it was started on. */
    public function termsOf(Subscription $subscription): TrialTerms
    {
        return $this->catalogue->soldTo($subscription)->plan(Plan::Enterprise)->trial ?? $this->terms();
    }

    /** @return ?string the refusal of a new trial, null when one may start */
    public function refusalToStart(Subscription $subscription): ?string
    {
        if ($this->trialRepository->countOf($subscription->getOrganisation()->getId()) >= $this->terms()->perOrganisation) {
            return 'billing.trial_had';
        }

        return Plan::Free === $subscription->getPlan() ? null : 'billing.trial_not_free';
    }

    /** @return ?string the refusal of an extension, null when one may be given */
    public function refusalToExtend(Subscription $subscription, ?Trial $trial): ?string
    {
        if (null === $trial) {
            return 'billing.trial_none';
        }

        return $trial->getExtensions() >= $this->termsOf($subscription)->extensions ? 'billing.trial_extended_once' : null;
    }

    /**
     * Where the organisation stands, for the support console's Trial fact.
     *
     * @return array{state: 'never'|'on'|'had'|'paid', endsAt: ?string, extendedDays: int, canExtend: bool, days: int, extensionDays: int}
     */
    public function standing(Subscription $subscription): array
    {
        $trial = $this->trialRepository->findRunningOf($subscription->getOrganisation()->getId());
        $terms = null === $trial ? $this->terms() : $this->termsOf($subscription);
        $refusal = null === $trial ? $this->refusalToStart($subscription) : null;

        return [
            'state' => match (true) {
                null !== $trial => 'on',
                'billing.trial_had' === $refusal => 'had',
                null !== $refusal => 'paid',
                default => 'never',
            },
            'endsAt' => self::instant($trial?->getEndsAt()),
            'extendedDays' => $trial?->getExtendedDays() ?? 0,
            'canExtend' => null !== $trial && null === $this->refusalToExtend($subscription, $trial),
            'days' => $terms->days,
            'extensionDays' => $terms->extensionDays,
        ];
    }

    public function start(Organisation $organisation, User $staff, string $reason): Trial
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $staff, $reason): Trial {
            $subscription = $this->locked($organisation);
            $refusal = $this->refusalToStart($subscription);

            if (null !== $refusal) {
                throw new ApiException(ErrorCode::Conflict, $refusal, members: ['trial' => Str\after($refusal, 'billing.trial_') ?? $refusal]);
            }

            $terms = $this->terms();
            $now = $this->clock->now();
            $endsAt = $now->modify(Str\format('+%d days', $terms->days));
            $version = $this->entityManager->find(CatalogueVersion::class, $this->catalogue->inForce()->versionId)
                ?? throw new LogicException('The plans version in force is not stored.');
            $trial = new Trial($organisation, $now, $endsAt, $staff->getName(), $reason);
            $by = ChangedBy::staff($staff->getName(), $reason);
            [, $effects] = $this->planChangeEffects->of($subscription, Plan::Enterprise, $by);
            $before = ['plan' => $subscription->getPlan()->value, 'endsAt' => self::instant($subscription->getPeriodEnd())];

            $this->subscriptionChanger->moveOntoTerm($subscription, Plan::Enterprise, SubscriptionSource::Manual, $version, $now, $endsAt, $by, function () use ($trial, $effects, $organisation, $staff, $before, $endsAt, $reason): void {
                $this->entityManager->persist($trial);
                $effects();
                $this->audit(self::STARTED, $organisation, $staff, [
                    'plan' => [$before['plan'], Plan::Enterprise->value],
                    'endsAt' => [$before['endsAt'], self::instant($endsAt)],
                    'reason' => [null, $reason],
                ]);
                $this->trialMailer->started($trial);
            });

            return $trial;
        });
    }

    public function extend(Organisation $organisation, User $staff, int $days, string $reason): Trial
    {
        return $this->entityManager->wrapInTransaction(function () use ($organisation, $staff, $days, $reason): Trial {
            $subscription = $this->locked($organisation);
            $trial = $this->trialRepository->findRunningOf($organisation->getId());
            $refusal = $this->refusalToExtend($subscription, $trial);

            if (null !== $refusal || null === $trial) {
                throw new ApiException(ErrorCode::Conflict, $refusal ?? 'billing.trial_none', members: ['trial' => Str\after($refusal ?? 'billing.trial_none', 'billing.trial_') ?? 'none']);
            }

            $was = $trial->getEndsAt();
            $endsAt = $was->modify(Str\format('+%d days', $days));
            $by = ChangedBy::staff($staff->getName(), $reason);

            $this->subscriptionChanger->moveOntoTerm($subscription, Plan::Enterprise, SubscriptionSource::Manual, $subscription->getCatalogueVersion(), $subscription->getPeriodStart(), $endsAt, $by, function () use ($trial, $days, $endsAt, $was, $organisation, $staff, $reason): void {
                $trial->setEndsAt($endsAt);
                $trial->setExtensions($trial->getExtensions() + 1);
                $trial->setExtendedDays($trial->getExtendedDays() + $days);
                $this->audit(self::EXTENDED, $organisation, $staff, [
                    'plan' => [Plan::Enterprise->value, Plan::Enterprise->value],
                    'endsAt' => [self::instant($was), self::instant($endsAt)],
                    'days' => [null, $days],
                    'reason' => [null, $reason],
                ]);
            });

            return $trial;
        });
    }

    /** At its end the organisation returns to Free, with sc-581's switch-off and its email; nothing is deleted. */
    public function end(Trial $trial): void
    {
        $organisation = $trial->getOrganisation();
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $by = ChangedBy::system(
            Str\format('app:billing:trials:%s:end', $trial->getId()->toRfc4122()),
            'The Enterprise trial ended.',
        );
        [, $effects] = $this->planChangeEffects->of($subscription, Plan::Free, $by);

        $this->subscriptionChanger->moveOntoTerm($subscription, Plan::Free, SubscriptionSource::Manual, $subscription->getCatalogueVersion(), $trial->getEndsAt(), null, $by, function () use ($trial, $effects): void {
            $trial->setEndedAt($this->clock->now());
            $effects();
        });
    }

    /** A contract's term starting replaces the trial at once: no email about its end follows, and the organisation does not return to Free. Call inside the term's transaction. */
    public function replace(Organisation $organisation): void
    {
        $this->trialRepository->findRunningOf($organisation->getId())?->setEndedAt($this->clock->now());
    }

    /** The ending-soon email, once for each end the trial has had. */
    public function remindIfDue(Trial $trial): void
    {
        $endsAt = $trial->getEndsAt();

        if (self::same($trial->getEndingRemindedFor(), $endsAt) || $this->clock->now() < $endsAt->modify(Str\format('-%d days', TrialMailer::ENDING_NOTICE_DAYS))) {
            return;
        }

        $this->entityManager->wrapInTransaction(function () use ($trial, $endsAt): void {
            $this->trialMailer->endingSoon($trial);
            $trial->setEndingRemindedFor($endsAt);
        });
    }

    private function locked(Organisation $organisation): Subscription
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);

        return $subscription;
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function audit(string $action, Organisation $organisation, User $staff, array $changes): void
    {
        $this->auditor->record($action, PlanChanger::SUBJECT, $organisation->getId(), Actor::Agent, $staff->getId(), $staff->getName(), $changes);
    }

    private static function instant(?DateTimeImmutable $at): ?string
    {
        return $at?->format(DateTimeInterface::ATOM);
    }

    private static function same(?DateTimeImmutable $one, DateTimeImmutable $other): bool
    {
        return null !== $one && $one->getTimestamp() === $other->getTimestamp();
    }
}
