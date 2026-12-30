<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\Plan\PlanChangeEffects;
use App\Entity\Contract;
use App\Entity\ContractCardCancel;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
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
        private ContractStanding $contractStanding,
        private ContractCardInvoices $contractCardInvoices,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** Written with the name and reason of the staff who set it up, whenever its first day comes, replacing a trial still running (sc-147457). A card subscription it takes over from is kept to be cancelled at once, and its unused days refunded, and the card's past due or read-only gives way to what the contract's invoices say (sc-170199). A term changed while it runs ends there, so one term at a time is followed and reminded, and a reminder already sent for the same last day is not sent again. */
    public function start(Contract $contract): void
    {
        $organisation = $contract->getOrganisation();
        $timezone = $organisation->getTimezone();
        $replaced = $this->contractRepository->findRunningOf($organisation->getId());
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $by = ChangedBy::staff($contract->getAgentName(), $contract->getReason());
        $effects = Plan::Enterprise === $subscription->getPlan() ? null : $this->planChangeEffects->of($subscription, Plan::Enterprise, $by)[1];
        $card = SubscriptionSource::Paddle === $subscription->getSource() && SubscriptionStatus::Cancelled !== $subscription->getStatus() ? $subscription->getExternalRef() : null;

        $this->subscriptionChanger->moveOntoTerm(
            $subscription,
            Plan::Enterprise,
            SubscriptionSource::Invoice,
            $contract->getCatalogueVersion(),
            ContractCalendar::startOf($contract->getStartsOn(), $timezone),
            ContractCalendar::startOf($contract->getEndsOn()->modify('+1 day'), $timezone),
            $by,
            function () use ($contract, $replaced, $effects, $organisation, $card, $by): void {
                $now = $this->clock->now();
                $contract->setStartedAt($now);
                $this->enterpriseTrials->replace($organisation);

                if (null !== $card) {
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

                if (null !== $card) {
                    $this->contractStanding->settle($organisation, static fn (): ChangedBy => $by);
                }
            },
        );
    }

    /** The day after its last: a renewal that follows at once takes over, and otherwise the organisation returns to Free. A contract ended since it was read is left as it now is. */
    public function end(Contract $contract): void
    {
        $this->entityManager->refresh($contract);

        if (null !== $contract->getEndedAt()) {
            return;
        }

        $following = $this->contractRepository->findFollowing($contract);
        $firstFreeDay = $contract->getEndsOn()->modify('+1 day');

        if (null !== $following && $following->getStartsOn() <= $firstFreeDay) {
            $contract->setEndedAt($this->clock->now());
            $this->start($following);

            return;
        }

        $organisation = $contract->getOrganisation();
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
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
            ContractCalendar::startOf($firstFreeDay, $organisation->getTimezone()),
            null,
            $by,
            function () use ($subscription, $contract, $effects): void {
                $contract->setEndedAt($this->clock->now());
                $effects();
                $this->includedCredits->planEnded($subscription);
            },
        );
    }
}
