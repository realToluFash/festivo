<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Enum\BillingInterval;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use App\Repository\InvoiceRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psr\Log\LoggerInterface;

/** A Paddle transaction as Tax and invoices lists it (sc-3940): only once Paddle has issued it, under one of four statuses, and never under a guessed one. */
final readonly class PaddleInvoices
{
    /** Not issued yet, so not an invoice. */
    private const array DRAFTS = ['draft', 'ready'];

    public function __construct(
        private InvoiceRepository $invoiceRepository,
        private EntityManagerInterface $entityManager,
        private LoggerInterface $logger,
    ) {
    }

    public function record(BillingAccount $account, mixed $data): void
    {
        $transaction = Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'invoice_number' => Type\optional(Type\nullable(Type\string())),
            'billed_at' => Type\optional(Type\nullable(Type\string())),
            'updated_at' => Type\optional(Type\string()),
            'currency_code' => Type\optional(Type\string()),
            'items' => Type\optional(Type\vec(Type\shape([
                'price' => Type\optional(Type\nullable(Type\shape([
                    'description' => Type\optional(Type\nullable(Type\string())),
                    'billing_cycle' => Type\optional(Type\nullable(Type\shape(['interval' => Type\string()], true))),
                ], true))),
            ], true))),
            'details' => Type\optional(Type\nullable(Type\shape([
                'totals' => Type\shape(['grand_total' => Type\numeric_string()], true),
                'adjusted_totals' => Type\optional(Type\nullable(Type\shape([
                    'grand_total' => Type\optional(Type\numeric_string()),
                ], true))),
            ], true))),
        ], true)->coerce($data);
        $details = $transaction['details'] ?? null;
        $currency = $transaction['currency_code'] ?? null;
        $updated = $transaction['updated_at'] ?? null;

        // Every transaction Paddle sends carries these; without them there is nothing to list.
        if (null === $details || null === $currency || null === $updated) {
            return;
        }

        $updatedAt = new DateTimeImmutable($updated);
        $invoice = $this->invoiceRepository->findOneBy(['providerRef' => $transaction['id']]);

        if (null !== $invoice && $invoice->getProviderUpdatedAt() > $updatedAt) {
            return;
        }

        $total = (int) $details['totals']['grand_total'];
        $adjusted = $details['adjusted_totals']['grand_total'] ?? null;
        $status = $this->statusOf($transaction['status'], $total, null === $adjusted ? null : (int) $adjusted, $transaction['id']);
        $number = $transaction['invoice_number'] ?? null;
        $billedAt = $transaction['billed_at'] ?? null;

        if (null === $status || null === $number || null === $billedAt) {
            if (null !== $invoice) {
                $this->entityManager->remove($invoice);
            }

            return;
        }

        $price = $transaction['items'][0]['price'] ?? null;
        $plan = Plan::tryFrom(Str\before($price['description'] ?? '', ' ') ?? '');
        $interval = BillingInterval::tryFrom($price['billing_cycle']['interval'] ?? '');

        if (null === $invoice) {
            $invoice = new Invoice($account, $transaction['id'], $number, new DateTimeImmutable($billedAt), $total, $currency, $status, $updatedAt);
            $this->entityManager->persist($invoice);
        }

        $invoice->setNumber($number);
        $invoice->setIssuedAt(new DateTimeImmutable($billedAt));
        $invoice->setTotal($total);
        $invoice->setCurrency($currency);
        $invoice->setStatus($status);
        $invoice->setPlan($plan, null === $plan ? null : $interval);
        $invoice->setProviderUpdatedAt($updatedAt);
    }

    /** Paddle's own statuses (Transactions, `status`); a refund shows as what is left to pay, nothing once the whole amount is back. */
    private function statusOf(string $status, int $total, ?int $adjusted, string $reference): ?InvoiceStatus
    {
        return match ($status) {
            'billed' => InvoiceStatus::Due,
            'past_due' => InvoiceStatus::Failed,
            'paid', 'completed' => $total > 0 && 0 === $adjusted ? InvoiceStatus::Refunded : InvoiceStatus::Paid,
            default => $this->unlisted($status, $reference),
        };
    }

    private function unlisted(string $status, string $reference): null
    {
        if (!Iter\contains(self::DRAFTS, $status)) {
            $this->logger->warning('A Paddle transaction has a status the invoice list has no place for, so it is not listed.', [
                'status' => $status,
                'transaction' => $reference,
            ]);
        }

        return null;
    }
}
