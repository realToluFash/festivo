<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract;

use App\Domain\Billing\Contract\Interfaces\InvoiceProviderInterface;
use App\Domain\Billing\Contract\Model\ProviderInvoice;
use App\Domain\Billing\Contract\Model\ProviderInvoiceState;
use App\Entity\ContractSave;
use App\Repository\ContractInvoiceRepository;
use App\Repository\ContractSaveRepository;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** The hourly run cancels each invoice the provider issued for a contract save Soirely did not keep (sc-121152); a save in its first minutes may still be in progress, and an invoice a saved contract holds is never cancelled. */
final readonly class UnkeptSaves
{
    public const int IN_PROGRESS_MINUTES = 5;

    public function __construct(
        private ContractSaveRepository $contractSaveRepository,
        private ContractInvoiceRepository $contractInvoiceRepository,
        private InvoiceProviderInterface $invoiceProvider,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function settle(DateTimeImmutable $runBegan): void
    {
        $open = $this->contractSaveRepository->findOpenBegunBy($runBegan->modify(Str\format('-%d minutes', self::IN_PROGRESS_MINUTES)));

        foreach (Dict\group_by($open, static fn (ContractSave $save): string => $save->getBillingAccount()->getId()->toRfc4122()) as $saves) {
            try {
                $invoices = $this->invoiceProvider->invoicesOf($saves[0]->getBillingAccount());
            } catch (Throwable $exception) {
                $this->logger->error('Billing: the contracts run could not list the provider\'s invoices of an unfinished contract save; the next run tries again.', ['exception' => $exception, 'organisation' => $saves[0]->getOrganisation()->getId()->toRfc4122()]);

                continue;
            }

            foreach ($saves as $save) {
                try {
                    $this->settleOne($save, Vec\filter($invoices, static fn (ProviderInvoice $invoice): bool => $invoice->contractId === $save->getId()->toRfc4122()));
                } catch (Throwable $exception) {
                    $this->logger->error('Billing: the contracts run could not settle an unfinished contract save; the next run tries again.', ['exception' => $exception, 'save' => $save->getId()->toRfc4122()]);
                }
            }
        }
    }

    /**
     * Every cancel goes before anything is logged or settled, so a cancel that fails leaves the save to the next run without logging any of it twice.
     *
     * @param list<ProviderInvoice> $invoices
     */
    private function settleOne(ContractSave $save, array $invoices): void
    {
        $unkept = Vec\filter($invoices, fn (ProviderInvoice $invoice): bool => null === $this->contractInvoiceRepository->findOneByProviderRef($invoice->ref));

        foreach ($unkept as $invoice) {
            if (ProviderInvoiceState::Unpaid === $invoice->state) {
                $this->invoiceProvider->cancel($invoice->ref);
            }
        }

        foreach ($unkept as $invoice) {
            $named = ['organisation' => $save->getOrganisation()->getName(), 'organisationId' => $save->getOrganisation()->getId()->toRfc4122(), 'transaction' => $invoice->ref, 'status' => $invoice->status];

            match ($invoice->state) {
                ProviderInvoiceState::Paid => $this->logger->error(Str\format('Billing: %s paid invoice %s, issued for a contract save Soirely did not keep. Refund it in Paddle.', $named['organisation'], $invoice->ref), $named),
                ProviderInvoiceState::Unknown => $this->logger->error(Str\format('Billing: invoice %s of %s, issued for a contract save Soirely did not keep, is %s, so it was not cancelled. Look at it in Paddle.', $invoice->ref, $named['organisation'], $invoice->status), $named),
                ProviderInvoiceState::Unpaid, ProviderInvoiceState::Cancelled => null,
            };
        }

        $this->contractSaveRepository->settle($save->getId(), $this->clock->now());
    }
}
