<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\StatusChangeEffects;
use App\Domain\Billing\SubscriptionChanger;
use App\Entity\ContractInvoice;
use App\Entity\Organisation;
use App\Enum\ContractInvoiceStatus;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractInvoiceRepository;
use App\Repository\SubscriptionRepository;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Whether an organisation on a contract has paid, from its unpaid invoices: past due once the provider says an invoice is, read-only from the 31st day after its due date, active once nothing is overdue. A live event keeps running whatever this says (sc-613). */
final readonly class ContractStanding
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private SubscriptionRepository $subscriptionRepository,
        private SubscriptionChanger $subscriptionChanger,
        private StatusChangeEffects $statusChangeEffects,
        private ClockInterface $clock,
    ) {
    }

    /** The oldest invoice past its due date, which sets the date read-only starts; null while none is. */
    public function oldestOverdue(Organisation $organisation): ?ContractInvoice
    {
        $today = ContractCalendar::today($this->clock->now(), $organisation->getTimezone());

        return Iter\first(Vec\filter(
            $this->contractInvoiceRepository->findUnpaidOf($organisation->getId()),
            static fn (ContractInvoice $invoice): bool => $invoice->getDueOn() < $today,
        ));
    }

    /** Moves the subscription to what its invoices say, writing one status line when it changes. */
    public function settle(Organisation $organisation, ChangedBy $by): void
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $held = $subscription->getStatus();

        if (SubscriptionStatus::Active !== $held && SubscriptionStatus::PastDue !== $held && SubscriptionStatus::ReadOnly !== $held) {
            return;
        }

        $wanted = $this->wanted($organisation);

        if ($wanted === $held) {
            return;
        }

        $this->subscriptionChanger->changeStatus(
            $subscription,
            $wanted,
            $by,
            $this->statusChangeEffects->of($subscription, $wanted, $by, emails: false),
        );
    }

    private function wanted(Organisation $organisation): SubscriptionStatus
    {
        $today = ContractCalendar::today($this->clock->now(), $organisation->getTimezone());
        $unpaid = $this->contractInvoiceRepository->findUnpaidOf($organisation->getId());

        foreach ($unpaid as $invoice) {
            if (ContractCalendar::lastDayBeforeReadOnly($invoice->getDueOn()) < $today) {
                return SubscriptionStatus::ReadOnly;
            }
        }

        return Iter\any($unpaid, static fn (ContractInvoice $invoice): bool => ContractInvoiceStatus::PastDue === $invoice->getStatus())
            ? SubscriptionStatus::PastDue
            : SubscriptionStatus::Active;
    }
}
