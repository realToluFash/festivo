<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\StatusChangeEffects;
use App\Domain\Billing\SubscriptionChanger;
use App\Entity\ContractInvoice;
use App\Entity\Organisation;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractInvoiceRepository;
use App\Repository\SubscriptionRepository;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Whether an organisation on a contract has paid, from its invoices listed Due (sc-118532): past due from the day after one's due date, read-only from the 31st day after it, active once none is overdue. A live event keeps running whatever this says (sc-613). An organisation Paddle now bills has left the contract's rules, though the old invoice stays owed (sc-220506). */
final readonly class ContractStanding
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private SubscriptionRepository $subscriptionRepository,
        private SubscriptionChanger $subscriptionChanger,
        private StatusChangeEffects $statusChangeEffects,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** The oldest invoice past its due date, which sets the date read-only starts; null while none is, or once Paddle bills the organisation. */
    public function oldestOverdue(Organisation $organisation): ?ContractInvoice
    {
        if (SubscriptionSource::Paddle === $this->subscriptionRepository->findCurrentOf($organisation->getId())->getSource()) {
            return null;
        }

        $today = ContractCalendar::today($this->clock->now(), $organisation->getTimezone());

        return Iter\first(Vec\filter(
            $this->contractInvoiceRepository->findDueOf($organisation->getId()),
            static fn (ContractInvoice $invoice): bool => $invoice->getDueOn() < $today,
        ));
    }

    /** Whether an unpaid invoice of its contract restricts it, now or once 30 days overdue. A plan bought while read-only takes over only once paid for, and until then the read-only is older than the plan (sc-220552). */
    public function isSetByInvoices(Organisation $organisation): bool
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $this->entityManager->refresh($subscription);

        if (SubscriptionSource::Paddle !== $subscription->getSource()) {
            return true;
        }

        $since = $subscription->getReadOnlySince();

        return null !== $since && $since < $subscription->getPeriodStart();
    }

    /**
     * Moves the subscription to what its invoices say, writing one status line when it changes.
     *
     * @param Closure(SubscriptionStatus): ChangedBy $by given the status moved to, so a reason can be true for it
     */
    public function settle(Organisation $organisation, Closure $by): void
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisation->getId());
        $held = $subscription->getStatus();

        if (SubscriptionSource::Paddle === $subscription->getSource()) {
            return;
        }

        if (SubscriptionStatus::Active !== $held && SubscriptionStatus::PastDue !== $held && SubscriptionStatus::ReadOnly !== $held) {
            return;
        }

        $wanted = $this->wanted($organisation);

        if ($wanted === $held) {
            return;
        }

        $by = $by($wanted);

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
        $oldest = Iter\first($this->contractInvoiceRepository->findDueOf($organisation->getId()));

        return match (true) {
            null === $oldest || $oldest->getDueOn() >= $today => SubscriptionStatus::Active,
            ContractCalendar::lastDayBeforeReadOnly($oldest->getDueOn()) < $today => SubscriptionStatus::ReadOnly,
            default => SubscriptionStatus::PastDue,
        };
    }
}
