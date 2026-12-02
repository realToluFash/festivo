<?php

declare(strict_types=1);

namespace App\Integrations\Paddle\Command;

use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Repository\ContractInvoiceRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** Contract invoices issued before Tax and invoices listed them (sc-613, then sc-3940) get no webhook that would list them, a paid one least of all; each is read from Paddle once and listed as its webhook would have. Run again, it changes only what Paddle changed. */
#[AsCommand(name: 'app:invoices:list-contract-invoices', description: 'List every contract invoice already issued in Tax and invoices, as Paddle has it now')]
final readonly class ListContractInvoicesCommand
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private PaddleApi $paddleApi,
        private PaddleInvoices $paddleInvoices,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $invoices = $this->contractInvoiceRepository->findAll();

        foreach ($invoices as $invoice) {
            $this->paddleInvoices->record($invoice->getContract()->getBillingAccount(), $this->paddleApi->transaction($invoice->getProviderRef()));
            $this->entityManager->flush();
        }

        $io->writeln(Str\format('Read %d contract invoices from Paddle.', Iter\count($invoices)));

        return Command::SUCCESS;
    }
}
