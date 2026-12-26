<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Refund\Model\ProviderRefund;
use App\Entity\PaymentRefund;
use App\Enum\InvoiceStatus;
use App\Locale\Money;
use App\Repository\PaymentRefundRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Exception;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** A refund kept in the last 5 minutes may still be being asked of Paddle, so it is left alone (sc-166197). */
final readonly class UnheardRefunds
{
    public const int IN_PROGRESS_MINUTES = 5;

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $managerRegistry,
        private PaymentRefundRepository $paymentRefundRepository,
        private SubscriptionRepository $subscriptionRepository,
        private PaymentProviderInterface $paymentProvider,
        private LoggerInterface $logger,
        private RefundSettlements $refundSettlements,
    ) {
    }

    /** @return int how many it settled */
    public function settle(DateTimeImmutable $runBegan): int
    {
        $settled = 0;

        $unheard = Vec\map($this->paymentRefundRepository->findUnheardBy($runBegan->modify(Str\format('-%d minutes', self::IN_PROGRESS_MINUTES))), static fn (PaymentRefund $refund): Uuid => $refund->getId());

        foreach ($unheard as $id) {
            // A save that failed closed the manager, and the refunds after it are each read afresh in a new one.
            if (!$this->entityManager->isOpen()) {
                $this->managerRegistry->resetManager();
            }

            $refund = $this->paymentRefundRepository->find($id);

            if (null === $refund) {
                continue;
            }

            $settled += $this->holdingPayment($refund->getInvoice()->getProviderRef(), fn (): bool => $this->readAndSettle($refund, $runBegan)) ? 1 : 0;
        }

        return $settled;
    }

    /**
     * Paddle is read under the lock its webhook takes, so a webhook landing between the read and the save waits for the save and then finds the refund (sc-166197).
     *
     * @param callable(): bool $work
     */
    private function holdingPayment(string $transactionRef, callable $work): bool
    {
        $connection = $this->entityManager->getConnection();
        $connection->executeQuery('SELECT pg_advisory_lock(hashtext(:ref))', ['ref' => $transactionRef]);

        try {
            return $work();
        } finally {
            $connection->executeQuery('SELECT pg_advisory_unlock(hashtext(:ref))', ['ref' => $transactionRef]);
        }
    }

    private function readAndSettle(PaymentRefund $refund, DateTimeImmutable $runBegan): bool
    {
        $invoice = $refund->getInvoice();

        try {
            $held = $this->paymentProvider->refundsOf($invoice);
        } catch (Exception $exception) {
            $this->logger->warning(Str\format('Billing: the refunds run could not read Paddle\'s refunds of invoice %s; the next run tries again.', $invoice->getNumber()), ['exception' => $exception, 'refund' => $refund->getId()->toRfc4122()]);

            return false;
        }

        try {
            return $this->settleOne($refund, $held, $runBegan);
        } catch (Exception $exception) {
            $this->logger->error(Str\format('Billing: the refunds run could not settle a refund of invoice %s; the next run tries again.', $invoice->getNumber()), ['exception' => $exception, 'refund' => $refund->getId()->toRfc4122()]);

            return false;
        }
    }

    /** @param list<ProviderRefund> $held */
    private function settleOne(PaymentRefund $refund, array $held, DateTimeImmutable $at): bool
    {
        return $this->entityManager->wrapInTransaction(function () use ($refund, $held, $at): bool {
            $invoice = $refund->getInvoice();
            $this->entityManager->getConnection()->executeQuery('SELECT id FROM invoices WHERE id = :id FOR UPDATE', ['id' => $invoice->getId()->toRfc4122()]);
            $this->entityManager->refresh($invoice);
            $this->entityManager->refresh($refund);

            if (!$refund->isUnheard()) {
                return false;
            }

            $made = $this->made($refund, $held);
            $now = $at->setTimezone(new DateTimeZone('UTC'));

            if (null === $made) {
                $refund->unmade($now);
                $this->logger->warning(Str\format(
                    'Billing: Paddle holds no refund of %s on invoice %s of %s, asked while its answer was lost; it shows Refund not made.',
                    Money::written($refund->getAmount(), $refund->getCurrency()) . ' ' . $refund->getCurrency(),
                    $invoice->getNumber(),
                    $this->organisationName($refund),
                ), ['refund' => $refund->getId()->toRfc4122(), 'invoice' => $invoice->getId()->toRfc4122(), 'organisation' => $refund->getOrganisationId()?->toRfc4122()]);
                $this->refundSettlements->termRefundRefused($refund, RefundSettlements::NOT_HELD);
            } else {
                $refund->heard($made->ref);

                if (null !== $made->refunded && $refund->settled($made->refunded, $now) && !$made->refunded) {
                    $this->refundSettlements->termRefundRefused($refund, RefundSettlements::REJECTED_UNHEARD);
                }
            }

            // Every refund Paddle has made of it counts, a dashboard's too, as its transaction's webhook would have it.
            $refunded = Math\sum(Vec\map(Vec\filter($held, static fn (ProviderRefund $one): bool => true === $one->refunded), static fn (ProviderRefund $one): int => $one->total));

            if ($refunded > $invoice->getRefunded()) {
                $invoice->setRefunded(Math\minva($refunded, $invoice->getTotal()));

                if (InvoiceStatus::Paid === $invoice->getStatus() && $invoice->getRefunded() >= $invoice->getTotal()) {
                    $invoice->setStatus(InvoiceStatus::Refunded);
                }
            }

            $this->entityManager->flush();
            $this->refundSettlements->answered($invoice);

            return true;
        });
    }

    /** @param list<ProviderRefund> $held */
    private function made(PaymentRefund $refund, array $held): ?ProviderRefund
    {
        $since = $refund->getRequestedAt();

        return Iter\first(Vec\filter($held, fn (ProviderRefund $one): bool => $one->total === $refund->getAmount()
            && null !== $since
            && $one->createdAt >= $since
            && !$this->paymentRefundRepository->isHeldByAnother($refund, $one->ref)));
    }

    private function organisationName(PaymentRefund $refund): string
    {
        $id = $refund->getOrganisationId();
        $paying = null === $id ? null : $this->subscriptionRepository->findOneBy(['organisation' => $id, 'billingAccount' => $refund->getBillingAccount()]);

        return $paying?->getOrganisation()->getName() ?? ($id?->toRfc4122() ?? 'an organisation no longer on the account');
    }
}
