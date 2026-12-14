<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanChange;

use App\Audit\Auditor;
use App\Domain\Billing\PlanChange\Mail\PlanEnquiryMailer;
use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\Plan;
use App\Repository\ContractRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** Talk to us: one request to Soirely staff, by email and audited, at most once in 24 hours for an organisation (sc-3935). */
final readonly class PlanEnquiries
{
    public const string SENT = 'organisation.plan_enquiry_sent';

    private const string WINDOW = '-24 hours';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private Contracts $contracts,
        private PlanComparison $planComparison,
        private PlanDifferences $planDifferences,
        private PlanEnquiryMailer $planEnquiryMailer,
        private Auditor $auditor,
        private CountryTable $countryTable,
        private ContractRepository $contractRepository,
    ) {
    }

    /**
     * @param Plan $plan the plan asked about; a contract organisation asks about its own, with its end date in place of what changes
     *
     * @return array{sent: bool, sentAt: DateTimeImmutable} not sent, with the first request's time, when one went within 24 hours
     */
    public function send(Subscription $subscription, Plan $plan, User $by): array
    {
        return $this->entityManager->wrapInTransaction(function () use ($subscription, $plan, $by): array {
            // Locked and read again, so two presses at once send one request.
            $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);
            $now = $this->clock->now();
            $last = $subscription->getEnquirySentAt();

            if (null !== $last && $last > $now->modify(self::WINDOW)) {
                return ['sent' => false, 'sentAt' => $last];
            }

            $subscription->setEnquirySentAt($now);
            $organisation = $subscription->getOrganisation();

            $country = $subscription->getBillingAccount()->getCountryCode();
            $trialEnd = $subscription->getPeriodEnd();

            if (!$this->countryTable->of($country)->sold) {
                $this->planEnquiryMailer->aboutCountry($organisation, $by, $plan, $country);
            } elseif ($this->contracts->isTrial($subscription) && null !== $trialEnd) {
                $this->planEnquiryMailer->aboutTrial($organisation, $by, $subscription->getPlan(), $trialEnd);
            } elseif ($this->contracts->covers($subscription)) {
                $plan = $subscription->getPlan();
                $contract = $this->contractRepository->findRunningOf($organisation->getId()) ?? $this->contractRepository->findCurrentOf($organisation->getId());
                $this->planEnquiryMailer->aboutContract($organisation, $by, $plan, $contract?->getEndsOn() ?? $subscription->getPeriodEnd());
            } else {
                $this->planEnquiryMailer->aboutPlan($organisation, $by, $plan, $this->planDifferences->between(
                    $organisation,
                    $this->planComparison->termsOf($subscription, $subscription->getPlan()),
                    $this->planComparison->termsOf($subscription, $plan),
                    $this->planDifferences->meter($organisation),
                ));
            }

            $this->auditor->record(
                self::SENT,
                PlanChanger::SUBJECT,
                $organisation->getId(),
                Actor::User,
                $by->getId(),
                null,
                [
                    'plan' => [$subscription->getPlan()->value, $plan->value],
                ],
            );

            return ['sent' => true, 'sentAt' => $now];
        });
    }
}
