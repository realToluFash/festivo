<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Audit\Auditor;
use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\UnconfirmedPurchase;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Entity\Subscription;
use App\Enum\Permission;
use App\Enum\SubscriptionStatus;
use Closure;
use DateTimeImmutable;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** What follows a change in whether an organisation has paid: it is audited with the provider's event, and past due, read-only and paid each email billing.read once (sc-3937). */
final readonly class StatusChangeEffects
{
    public const string CHANGED = 'organisation.subscription_status_changed';

    public function __construct(
        private Auditor $auditor,
        private NotificationScheduler $notificationScheduler,
        private Catalogue $catalogue,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Call before the status is written: it reads the status the subscription still holds.
     *
     * @param bool $emails false where the rail emails its own words, as a contract's invoice does (sc-613)
     *
     * @return ?Closure(): void what to write in the change's transaction, null when the status stays
     */
    public function of(Subscription $subscription, SubscriptionStatus $to, ChangedBy $by, ?DateTimeImmutable $retryAt = null, bool $emails = true): ?Closure
    {
        $from = $subscription->getStatus();

        if ($from === $to) {
            return null;
        }

        $organisationId = $subscription->getOrganisation()->getId();
        $at = $by->at ?? $this->clock->now();
        $paid = SubscriptionStatus::Active === $to && (SubscriptionStatus::PastDue === $from || SubscriptionStatus::ReadOnly === $from);
        $emails = $emails && (SubscriptionStatus::PastDue === $to || SubscriptionStatus::ReadOnly === $to || $paid);
        $readOnlyAt = SubscriptionStatus::PastDue === $to ? $this->readOnlyAt($subscription, $subscription->getPastDueSince() ?? $at) : null;

        return function () use ($organisationId, $from, $to, $by, $at, $emails, $retryAt, $readOnlyAt): void {
            $this->auditor->record(self::CHANGED, PlanChanger::SUBJECT, $organisationId, $by->actorType, $by->actorId, $by->actorLabel, ['status' => [$from->value, $to->value]]);

            if (!$emails) {
                return;
            }

            $key = Str\format('billing-status:%s:%s:%s', $organisationId->toRfc4122(), $to->value, $at->format(\DATE_ATOM));

            $this->notificationScheduler->schedule(
                BillingStatusNotice::NAME,
                $key,
                $key,
                Trigger::at($this->clock->now()),
                Audience::membersWithPermission($organisationId, Permission::BillingRead),
                BillingStatusNotice::payload($organisationId, $to, SubscriptionStatus::PastDue === $to ? $retryAt : null, $readOnlyAt),
            );
        };
    }

    /** The first failure and the catalogue's days of retries (sc-3928): the date past due says it becomes read-only. */
    public function readOnlyAt(Subscription $subscription, DateTimeImmutable $pastDueSince): ?DateTimeImmutable
    {
        $terms = $this->catalogue->inForce()->plan($subscription->getPlan())->nonPayment;

        return null === $terms ? null : $pastDueSince->modify(Str\format('+%d days', $terms->retryDays));
    }

    /** When a purchase nobody paid for is cancelled at the provider: the days its plan would be read-only for, from the day it was bought. */
    public function purchaseEndsAt(UnconfirmedPurchase $purchase): ?DateTimeImmutable
    {
        $terms = $this->catalogue->inForce()->plan($purchase->state->plan)->nonPayment;

        return null === $terms ? null : $purchase->boughtAt->modify(Str\format('+%d days', $terms->readOnlyDays));
    }

    /** When a read-only organisation moves to Free. */
    public function freeAt(Subscription $subscription): ?DateTimeImmutable
    {
        $since = $subscription->getReadOnlySince();
        $terms = $this->catalogue->inForce()->plan($subscription->getPlan())->nonPayment;

        return null === $since || null === $terms ? null : $since->modify(Str\format('+%d days', $terms->readOnlyDays));
    }
}
