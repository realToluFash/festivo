<?php

declare(strict_types=1);

namespace App\Integrations\Paddle;

use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\Organisation;
use App\Enum\BillingInterval;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use App\Repository\InvoiceRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Log\LoggerInterface;

/** A Paddle transaction as Tax and invoices lists it (sc-3940): only once Paddle has issued it, under one of four statuses, and never under a guessed one. */
final readonly class PaddleInvoices
{
    /** Not issued yet, or cancelled with nothing due (sc-121133): expected, and never listed. */
    private const array UNLISTED = ['draft', 'ready', 'canceled'];

    public function __construct(
        private InvoiceRepository $invoiceRepository,
        private EntityManagerInterface $entityManager,
        private LoggerInterface $logger,
    ) {
    }

    /** A contract's invoice is listed Due as Paddle issues it, so chasing it never waits on its webhook (sc-118532). */
    public function issued(BillingAccount $account, mixed $data): void
    {
        if ($this->record($account, $data)) {
            return;
        }

        $reference = Type\shape(['id' => Type\string()], true)->coerce($data)['id'];

        if (null === $this->invoiceRepository->findOneBy(['providerRef' => $reference])?->getStatus()) {
            $this->logger->warning('A contract invoice Paddle issued could not be listed, so it is not chased until its webhook lists it.', [
                'transaction' => $reference,
            ]);
        }
    }

    /** @return bool false when it changed nothing: an event older than the last one taken, or a transaction with nothing to list */
    public function record(BillingAccount $account, mixed $data, ?Organisation $organisation = null): bool
    {
        $transaction = Type\shape([
            'id' => Type\string(),
            'status' => Type\string(),
            'invoice_number' => Type\optional(Type\nullable(Type\string())),
            'billed_at' => Type\optional(Type\nullable(Type\string())),
            'updated_at' => Type\optional(Type\string()),
            'currency_code' => Type\optional(Type\string()),
            'subscription_id' => Type\optional(Type\nullable(Type\string())),
            'origin' => Type\optional(Type\nullable(Type\string())),
            'billing_period' => Type\optional(Type\nullable(Type\shape(['starts_at' => Type\string(), 'ends_at' => Type\string()], true))),
            'custom_data' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
            'items' => Type\optional(Type\vec(Type\shape([
                'price' => Type\optional(Type\nullable(Type\shape([
                    'name' => Type\optional(Type\nullable(Type\string())),
                    'description' => Type\optional(Type\nullable(Type\string())),
                    'billing_cycle' => Type\optional(Type\nullable(Type\shape(['interval' => Type\string()], true))),
                    'custom_data' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
                ], true))),
            ], true))),
            'details' => Type\optional(Type\nullable(Type\shape([
                'totals' => Type\shape(['grand_total' => Type\numeric_string()], true),
                'line_items' => Type\optional(Type\vec(Type\shape([
                    'product' => Type\optional(Type\nullable(Type\dict(Type\string(), Type\mixed()))),
                    'proration' => Type\optional(Type\nullable(Type\shape([
                        'billing_period' => Type\optional(Type\nullable(Type\shape(['starts_at' => Type\string(), 'ends_at' => Type\string()], true))),
                    ], true))),
                ], true))),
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
            return false;
        }

        $updatedAt = new DateTimeImmutable($updated);
        // Held to the transaction's end, so a contract being recorded and a webhook about its invoice never both insert it (sc-118532).
        $this->entityManager->getConnection()->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:ref))', ['ref' => $transaction['id']]);
        $invoice = $this->invoiceRepository->findOneBy(['providerRef' => $transaction['id']]);

        if (null !== $invoice && $invoice->getProviderUpdatedAt() > $updatedAt) {
            return false;
        }

        $total = (int) $details['totals']['grand_total'];
        $adjusted = $details['adjusted_totals']['grand_total'] ?? null;
        $contract = null !== ($transaction['custom_data']['contract_id'] ?? null);
        $status = $this->statusOf($transaction['status'], $total, null === $adjusted ? null : (int) $adjusted, $transaction['id']);

        // A contract's invoice is paid by bank transfer, so no payment of it has failed (sc-613).
        if ($contract && InvoiceStatus::Failed === $status) {
            $status = InvoiceStatus::Due;
        }

        $number = $transaction['invoice_number'] ?? null;
        $billedAt = $transaction['billed_at'] ?? null;

        // Kept unlisted rather than removed, so an older event arriving after it lists nothing again.
        if (null === $status || null === $number || null === $billedAt) {
            $invoice?->setStatus(null);
            $invoice?->setProviderUpdatedAt($updatedAt);

            return null !== $invoice;
        }

        if (null === $invoice) {
            $invoice = new Invoice($account, $transaction['id'], $number, new DateTimeImmutable($billedAt), $total, $currency, $status, $updatedAt);
            $this->entityManager->persist($invoice);
        }

        if (null !== $organisation && !$contract) {
            $invoice->forOrganisation($organisation);
        }

        $invoice->setNumber($number);
        $invoice->setIssuedAt(new DateTimeImmutable($billedAt));
        $invoice->setTotal($total);
        $invoice->setCurrency($currency);
        $invoice->setRefunded(null === $adjusted ? 0 : Math\maxva(0, $total - (int) $adjusted));
        $invoice->setStatus($status);
        // A prorated charge, such as an upgrade's, may carry its stretch only on its line (sc-170199).
        $period = $transaction['billing_period'] ?? Iter\first(Vec\filter_nulls(Vec\map($details['line_items'] ?? [], static fn (array $line): ?array => $line['proration']['billing_period'] ?? null)));
        $startsAt = null === $period ? null : new DateTimeImmutable($period['starts_at']);

        // An upgrade pays only from the day it was made, whichever start Paddle sends; a renewal can be billed after its period starts.
        if (null !== $startsAt && 'subscription_update' === ($transaction['origin'] ?? null)) {
            $upgradedAt = new DateTimeImmutable($billedAt);
            $startsAt = $upgradedAt > $startsAt ? $upgradedAt : $startsAt;
        }

        $invoice->paysFor(
            $transaction['subscription_id'] ?? null,
            $startsAt,
            null === $period ? null : new DateTimeImmutable($period['ends_at']),
        );
        $this->name($invoice, $contract, $transaction['items'] ?? [], $details['line_items'] ?? []);
        $invoice->setProviderUpdatedAt($updatedAt);

        return true;
    }

    /**
     * @param list<array{price?: ?array{name?: ?string, description?: ?string, billing_cycle?: ?array{interval: string, ...}, custom_data?: ?array<string, mixed>, ...}, ...}> $items
     * @param list<array{product?: ?array<string, mixed>, ...}>                                                                                                                $lineItems
     */
    private function name(Invoice $invoice, bool $contract, array $items, array $lineItems): void
    {
        if ($contract) {
            $invoice->setWhatFor(true, null, null, null, null);

            return;
        }

        foreach ($items as $item) {
            $plan = Plan::tryFrom(Str\before($item['price']['description'] ?? '', ' ') ?? '');

            if (null !== $plan) {
                $invoice->setWhatFor(false, $plan, BillingInterval::tryFrom($item['price']['billing_cycle']['interval'] ?? ''), null, null);

                return;
            }
        }

        foreach ($items as $item) {
            $credits = Type\nullable(Type\int())->coerce($item['price']['custom_data']['credits'] ?? null);

            if (null !== $credits) {
                $invoice->setWhatFor(false, null, null, $credits, null);

                return;
            }
        }

        $name = Type\nullable(Type\string())->coerce($lineItems[0]['product']['name'] ?? null) ?? $items[0]['price']['name'] ?? $items[0]['price']['description'] ?? null;
        $invoice->setWhatFor(false, null, null, null, null === $name ? null : Str\slice($name, 0, 255));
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
        if (!Iter\contains(self::UNLISTED, $status)) {
            $this->logger->warning('A Paddle transaction has a status the invoice list has no place for, so it is not listed.', [
                'status' => $status,
                'transaction' => $reference,
            ]);
        }

        return null;
    }
}
