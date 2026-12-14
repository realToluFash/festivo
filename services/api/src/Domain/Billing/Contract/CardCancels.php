<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Audit\Auditor;
use App\Domain\Billing\Contract\Mail\ContractMailer;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Refund\PaymentRefunds;
use App\Entity\ContractCardCancel;
use App\Entity\Invoice;
use App\Entity\PaymentRefund;
use App\Entity\Subscription;
use App\Enum\Actor;
use App\Enum\InvoiceStatus;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractCardCancelRepository;
use App\Repository\InvoiceRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Math;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** A customer never pays twice for the same days (sc-3935): from a contract's first day its invoice pays, so the card it took over from is cancelled at once, and each card payment is refunded the share of its days from then (sc-170199). */
final readonly class CardCancels
{
    public const string CANCELLED = 'organisation.card_cancelled';

    /** A renewal Paddle charged just before the cancel can still be listed paid this long after, once its retries end (sc-3937). */
    public const int LATE_PAYMENT_DAYS = 40;

    private const int STAFF_AFTER_HOURS = 24;

    public function __construct(
        private ContractCardCancelRepository $contractCardCancelRepository,
        private SubscriptionRepository $subscriptionRepository,
        private InvoiceRepository $invoiceRepository,
        private PaymentProviderInterface $paymentProvider,
        private PaymentRefunds $paymentRefunds,
        private ContractMailer $contractMailer,
        private Auditor $auditor,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /** @return list<ContractCardCancel> */
    public function open(): array
    {
        return $this->contractCardCancelRepository->findOpen($this->clock->now()->modify(Str\format('-%d days', self::LATE_PAYMENT_DAYS)));
    }

    /** Asked again each run until Paddle confirms it, staff told once after 24 hours; then each paid payment of the subscription is refunded its share, once. */
    public function settle(ContractCardCancel $cancel): void
    {
        if (null === $cancel->getConfirmedAt() && !$this->cancel($cancel)) {
            return;
        }

        foreach ($this->invoiceRepository->findBy(['subscriptionRef' => $cancel->getSubscriptionRef(), 'status' => InvoiceStatus::Paid]) as $invoice) {
            $this->refund($cancel, $invoice);
        }
    }

    /** The share of the days it paid for that fall on or after the term's first day, in the organisation's zone, of what is left unrefunded, rounded half away from zero in the currency's minor unit. A payment with no stretch has none. */
    public static function share(Invoice $invoice, string $timezone, DateTimeImmutable $firstDay): int
    {
        $startsAt = $invoice->getPeriodStartsAt();
        $endsAt = $invoice->getPeriodEndsAt();
        $left = $invoice->getTotal() - $invoice->getRefunded();

        if (null === $startsAt || null === $endsAt || $left <= 0) {
            return 0;
        }

        $from = ContractCalendar::today($startsAt, $timezone);
        $until = ContractCalendar::today($endsAt, $timezone);
        $days = ContractCalendar::daysBetween($from, $until);
        $covered = ContractCalendar::daysBetween($from > $firstDay ? $from : $firstDay, $until);

        return match (true) {
            $days <= 0, $covered <= 0 => 0,
            $covered >= $days => $left,
            default => Math\div(2 * $left * $covered + $days, 2 * $days),
        };
    }

    private function cancel(ContractCardCancel $cancel): bool
    {
        $contract = $cancel->getContract();
        $subscription = $this->subscriptionRepository->findCurrentOf($contract->getOrganisation()->getId());

        // The organisation pays by card again through another subscription, which is not this cancel's to stop.
        if ($subscription->getExternalRef() !== $cancel->getSubscriptionRef()) {
            $this->unconfirmed($cancel, Str\format('The organisation now pays through subscription %s, so %s was not asked again.', $subscription->getExternalRef() ?? 'none', $cancel->getSubscriptionRef()));

            return false;
        }

        try {
            $this->paymentProvider->cancelNow($subscription);
        } catch (Throwable $failure) {
            if (SubscriptionStatus::Cancelled !== $this->heldStatus($subscription)) {
                $this->unconfirmed($cancel, $failure->getMessage(), $failure);

                return false;
            }
        }

        $this->entityManager->wrapInTransaction(function () use ($cancel, $contract): void {
            $cancel->confirmed($this->clock->now());
            $this->auditor->record(self::CANCELLED, 'Organisation', $contract->getOrganisation()->getId(), Actor::Agent, null, $contract->getAgentName(), [
                'contract' => [null, $contract->getId()->toRfc4122()],
                'subscription' => [null, $cancel->getSubscriptionRef()],
            ]);
            $this->entityManager->flush();
        });

        return true;
    }

    /** Paddle refuses to cancel what is already cancelled, by hand or otherwise. */
    private function heldStatus(Subscription $subscription): ?SubscriptionStatus
    {
        try {
            return $this->paymentProvider->subscriptionState($subscription)?->status;
        } catch (Throwable) {
            return null;
        }
    }

    private function unconfirmed(ContractCardCancel $cancel, string $words, ?Throwable $failure = null): void
    {
        $now = $this->clock->now();
        $this->logger->warning(Str\format('Billing: Paddle did not cancel card subscription %s for contract %s; the next contracts run asks again.', $cancel->getSubscriptionRef(), $cancel->getContract()->getId()->toRfc4122()), ['exception' => $failure, 'reason' => $words]);

        $this->entityManager->wrapInTransaction(function () use ($cancel, $words, $now): void {
            $cancel->refused(Str\slice($words, 0, 1000));

            if (null === $cancel->getStaffEmailedAt() && $cancel->getTermStartedAt()->modify(Str\format('+%d hours', self::STAFF_AFTER_HOURS)) <= $now) {
                $this->contractMailer->cardUncancelled($cancel);
                $cancel->staffEmailed($now);
            }

            $this->entityManager->flush();
        });
    }

    private function refund(ContractCardCancel $cancel, Invoice $invoice): void
    {
        $contract = $cancel->getContract();
        $timezone = $contract->getOrganisation()->getTimezone();
        $firstDay = $contract->getStartsOn();

        if (null === $invoice->getPeriodStartsAt() || null === $invoice->getPeriodEndsAt()) {
            $this->logger->warning(Str\format('Billing: card payment %s of cancelled subscription %s has no period, so none of it is refunded for contract %s; staff refund its share by hand.', $invoice->getProviderRef(), $cancel->getSubscriptionRef(), $contract->getId()->toRfc4122()));
        }

        $this->paymentRefunds->forTerm(
            $contract,
            $invoice,
            $cancel->getSubscriptionRef(),
            static fn (Invoice $paid): int => self::share($paid, $timezone, $firstDay),
            function (PaymentRefund $refund, string $words) use ($cancel): void {
                $this->contractMailer->cardRefundRefused($cancel, $refund, $words);
            },
        );
    }
}
