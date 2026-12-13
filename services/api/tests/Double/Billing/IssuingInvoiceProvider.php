<?php

declare(strict_types=1);

namespace App\Tests\Double\Billing;

use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Model\IssuedInvoice;
use App\Entity\BillingAccount;
use App\Entity\Contract;
use DateTimeImmutable;
use Psl\Str;

/** A provider that issues every contract's invoice at once, numbered in turn, and holds nothing else. */
final class IssuingInvoiceProvider implements InvoiceProviderInterface
{
    public int $issued = 0;

    public function __construct(
        private readonly DateTimeImmutable $issuedAt,
    ) {
    }

    public function issue(Contract $contract, int $amount): IssuedInvoice
    {
        ++$this->issued;

        return new IssuedInvoice(Str\format('txn_%d', $this->issued), $amount, $this->issuedAt, null);
    }

    public function cancel(string $invoiceRef): void
    {
    }

    public function invoicesOf(BillingAccount $account): array
    {
        return [];
    }

    public function list(Contract $contract, IssuedInvoice $issued): void
    {
    }

    public function pdf(string $invoiceRef): ?string
    {
        return null;
    }
}
