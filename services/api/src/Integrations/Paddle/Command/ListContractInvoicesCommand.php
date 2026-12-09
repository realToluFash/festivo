<?php

declare(strict_types=1);

namespace App\Integrations\Paddle\Command;

use App\Domain\Billing\Contract\ContractStanding;
use App\Domain\Billing\Model\ChangedBy;
use App\Entity\Organisation;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Repository\ContractInvoiceRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** Contract invoices issued before Tax and invoices listed them (sc-613, then sc-3940) get no webhook that would list them, a paid one least of all; each is read from Paddle and listed as its webhook would have, and each organisation's standing then follows its listed invoices, so where the two had disagreed Paddle's status decides (sc-118532). Run again, it changes only what Paddle changed. */
#[AsCommand(name: 'app:invoices:list-contract-invoices', description: 'List every contract invoice already issued in Tax and invoices, as Paddle has it now, and settle each organisation on it')]
final readonly class ListContractInvoicesCommand
{
    public function __construct(
        private ContractInvoiceRepository $contractInvoiceRepository,
        private PaddleApi $paddleApi,
        private PaddleInvoices $paddleInvoices,
        private ContractStanding $contractStanding,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $invoices = $this->contractInvoiceRepository->findAll();
        /** @var array<string, Organisation> $organisations */
        $organisations = [];

        foreach ($invoices as $invoice) {
            $transaction = $this->paddleApi->transaction($invoice->getProviderRef());
            $this->entityManager->wrapInTransaction(fn () => $this->paddleInvoices->record($invoice->getContract()->getBillingAccount(), $transaction));
            $organisation = $invoice->getContract()->getOrganisation();
            $organisations[$organisation->getId()->toRfc4122()] = $organisation;
        }

        $run = Uuid::v7()->toRfc4122();

        foreach (Dict\sort_by_key($organisations) as $id => $organisation) {
            $by = ChangedBy::system(
                Str\format('app:invoices:list-contract-invoices:%s:%s', $id, $run),
                'Paddle\'s status of the contract\'s invoices, read again.',
            );
            $this->contractStanding->settle($organisation, static fn (): ChangedBy => $by);
        }

        $io->writeln(Str\format('Read %d contract invoices from Paddle.', Iter\count($invoices)));

        return Command::SUCCESS;
    }
}
