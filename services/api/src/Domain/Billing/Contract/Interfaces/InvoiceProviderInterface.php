<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Interfaces;

use App\Domain\Billing\Contract\Exception\InvoiceRefused;
use App\Domain\Billing\Contract\Model\IssuedInvoice;
use App\Entity\Contract;

/** The `invoice` rail (sc-613): the provider numbers, taxes and collects a contract's invoice, manually, by bank transfer. */
interface InvoiceProviderInterface
{
    /**
     * Issues the term's invoice, its payment terms and purchase order on it.
     *
     * @param int $amount what the term costs after any discount, in the minor unit, before tax
     *
     * @throws InvoiceRefused when the provider will not issue it, with its reason
     */
    public function issue(Contract $contract, int $amount): IssuedInvoice;

    /** @return string where the provider's PDF of the invoice can be fetched for a short while */
    public function pdfUrl(string $invoiceRef): string;

    /** @return ?string the PDF itself, or null when the provider gives none now */
    public function pdf(string $invoiceRef): ?string;
}
