<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Plan;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\PlanCatalogue;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use Closure;
use Psl\Iter;
use Psr\Clock\ClockInterface;

/** What follows a plan change on any rail: it is audited, and one that switches settings off tells the administrators (sc-581, sc-3935). */
final readonly class PlanChangeEffects
{
    public function __construct(
        private Auditor $auditor,
        private PlanDowngradeMailer $planDowngradeMailer,
        private EnterpriseSettings $enterpriseSettings,
        private Catalogue $catalogue,
        private GuestDataRetentions $guestDataRetentions,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Call before the plan is written: the old terms are read from the subscription. A trial onto Enterprise leaves the fixed guest data period in force (sc-165328).
     *
     * @return array{list<PlanFeature>, Closure(): void} the settings the change switches off, and what to write in its transaction
     */
    public function of(Subscription $subscription, Plan $plan, ChangedBy $by, bool $trial = false, ?PlanCatalogue $destination = null): array
    {
        $organisation = $subscription->getOrganisation();
        $was = $subscription->getPlan();
        $terms = $this->catalogue->soldTo($subscription);
        $from = $terms->plan($was);
        $to = ($destination ?? $terms)->plan($plan);
        $switchedOff = $this->enterpriseSettings->switchedOff($organisation, $from, $to);
        $joinsDeletion = !$trial && !$from->unlocksSetting(PlanFeature::GuestDataDeletion) && $to->unlocksSetting(PlanFeature::GuestDataDeletion);

        return [$switchedOff, function () use ($organisation, $was, $plan, $by, $switchedOff, $joinsDeletion): void {
            $changes = ['plan' => [$was->value, $plan->value]];

            if (null !== $by->reason) {
                $changes['reason'] = [null, $by->reason];
            }

            $this->auditor->record(PlanChanger::CHANGED, PlanChanger::SUBJECT, $organisation->getId(), $by->actorType, $by->actorId, $by->actorLabel, $changes);

            if ($joinsDeletion) {
                $this->guestDataRetentions->joinedEnterprise($organisation);
            }

            if ([] !== $switchedOff) {
                $at = $by->at ?? $this->clock->now();

                if (Iter\contains($switchedOff, PlanFeature::GuestDataDeletion)) {
                    $this->guestDataRetentions->leftEnterprise($organisation, $at);
                }

                $this->planDowngradeMailer->send($organisation, $switchedOff, $at);
            }
        }];
    }

    /** The plan stays Enterprise, but by contract now, which ends the fixed guest data period a trial left in force (sc-165328). */
    public function contractReplacedTrial(Organisation $organisation): void
    {
        $this->guestDataRetentions->joinedEnterprise($organisation);
    }
}
