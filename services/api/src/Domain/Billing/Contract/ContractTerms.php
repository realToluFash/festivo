<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Entity\Contract;
use App\Entity\ContractCardCancel;
use App\Entity\Subscription;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use Closure;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** A contract's term starting and ending: Enterprise from its first day, with sc-581's settings switched on, and Free the day after its last unless a renewal follows, with sc-581's switch-off and email. Nothing is deleted (sc-613). */
final readonly class ContractTerms
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private SubscriptionChanger $subscriptionChanger,
        private PlanChangeEffects $planChangeEffects,
        private EnterpriseTrials $enterpriseTrials,
        private IncludedCredits $includedCredits,
        private Entitlements $entitlements,
        private ContractStanding $contractStanding,
        private ContractCardInvoices $contractCardInvoices,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** Written with the name and reason of the staff who set it up, whenever its first day comes, replacing a trial still running (sc-147457). A card subscription it takes over from is kept to be cancelled at once, and its unused days refunded, and the card's past due or read-only gives way to what the contract's invoices say (sc-170199). A term changed while it runs ends there, so one term at a time is followed and reminded, and a reminder already sent for the same last day is not sent again. One already started or ended is left as it now is. */
    public function start(Contract $contract): void
    {
        $this->whileHeld($contract, function (Subscription $subscription) use ($contract): void {
            if (null === $contract->getStartedAt() && null === $contract->getEndedAt()) {
                $this->moveOnto($contract, $subscription);
            }
        });
    }

    /** The day after its last: a term saved to follow or replace it takes over, and otherwise the organisation returns to Free. A contract ended since it was read is left as it now is. */
    public function end(Contract $contract): void
    {
        $this->whileHeld($contract, function (Subscription $subscription) use ($contract): void {
            if (null !== $contract->getEndedAt()) {
                return;
            }

            $successor = $this->contractRepository->findSuccessor($contract);

            if (null !== $successor) {
                $contract->setEndedAt($this->clock->now());
                $this->start($successor);

                return;
            }

            $this->returnToFree($contract, $subscription);
        });
    }

    private function moveOnto(Contract $contract, Subscription $subscription): void
    {
        $organisation = $contract->getOrganisation();
        $timezone = $organisation->getTimezone();
        $replaced = $this->contractRepository->findRunningOf($organisation->getId());
        $wasFree = Plan::Free === $subscription->getPlan();
        $by = ChangedBy::staff($contract->getAgentName(), $contract->getReason());
        $effects = Plan::Enterprise === $subscription->getPlan() ? null : $this->planChangeEffects->of($subscription, Plan::Enterprise, $by)[1];
        $billed = SubscriptionSource::Paddle === $subscription->getSource() && SubscriptionStatus::Cancelled !== $subscription->getStatus();
        $card = $billed || null !== $subscription->getUnconfirmedPurchase() ? $subscription->getExternalRef() : null;

        $this->subscriptionChanger->moveOntoTerm(
            $subscription,
            Plan::Enterprise,
            SubscriptionSource::Invoice,
            $contract->getCatalogueVersion(),
            ContractCalendar::startOf($contract->getStartsOn(), $timezone),
            ContractCalendar::startOf($contract->getEndsOn()->modify('+1 day'), $timezone),
            $by,
            function () use ($contract, $subscription, $wasFree, $replaced, $effects, $organisation, $card, $by): void {
                $now = $this->clock->now();
                $contract->setStartedAt($now);
                $this->enterpriseTrials->replace($organisation);

                if (null !== $card) {
                    $subscription->setUnconfirmedPurchase(null);
                    $cancel = new ContractCardCancel($contract, $card, $now);
                    $this->entityManager->persist($cancel);
                    $this->contractCardInvoices->cancelUnpaid($cancel);
                }

                if (null !== $replaced && !$replaced->getId()->equals($contract->getId())) {
                    $replaced->setEndedAt($now);
                    $remindedAt = $replaced->getRenewalRemindedAt();

                    if (null !== $remindedAt && $replaced->getEndsOn()->format('Y-m-d') === $contract->getEndsOn()->format('Y-m-d')) {
                        $contract->setRenewalRemindedAt($remindedAt);
                    }
                }

                if (null !== $effects) {
                    $effects();
                }

                if ($wasFree) {
                    $this->includedCredits->planStarted($subscription);
                }

                if (null !== $card) {
                    $this->contractStanding->settle($organisation, static fn (): ChangedBy => $by);
                }
            },
        );
    }

    private function returnToFree(Contract $contract, Subscription $subscription): void
    {
        $by = ChangedBy::system(
            Str\format('app:billing:contracts:%s:end', $contract->getId()->toRfc4122()),
            'The contract\'s term ended and was not renewed.',
        );
        [, $effects] = $this->planChangeEffects->of($subscription, Plan::Free, $by);

        $this->subscriptionChanger->moveOntoTerm(
            $subscription,
            Plan::Free,
            SubscriptionSource::Manual,
            $subscription->getCatalogueVersion(),
            ContractCalendar::startOf($contract->getEndsOn()->modify('+1 day'), $contract->getOrganisation()->getTimezone()),
            null,
            $by,
            function () use ($subscription, $contract, $effects): void {
                $contract->setEndedAt($this->clock->now());
                $effects();
                $this->includedCredits->planEnded($subscription);
            },
        );
    }

    /**
     * One term of an organisation starts or ends at a time: the contract is read again once its subscription is held.
     *
     * @param Closure(Subscription): void $work
     */
    private function whileHeld(Contract $contract, Closure $work): void
    {
        $organisationId = $contract->getOrganisation()->getId();

        $this->entityManager->wrapInTransaction(function () use ($contract, $organisationId, $work): void {
            $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);
            $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);
            $this->entityManager->refresh($contract);
            $work($subscription);
        });

        // After the commit: forgotten inside the transaction, a request in between re-caches the old plan.
        $this->entitlements->forget($organisationId);
    }
}
