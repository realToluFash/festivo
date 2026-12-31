<?php

declare(strict_types=1);

namespace App\Domain\Billing\Command;

use App\Domain\Billing\FirstUsSubscriptionAlert;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'app:billing:first-us-subscription-alert', description: 'Retry the alert for the first paid US subscription, or mark the trigger handled')]
final class FirstUsSubscriptionAlertCommand extends Command
{
    public function __construct(
        private readonly FirstUsSubscriptionAlert $firstUsSubscriptionAlert,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('handled', null, InputOption::VALUE_NONE, 'Suppress the alert if the first qualifying payment is already recorded on sc-201497');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        if ($input->getOption('handled')) {
            $this->firstUsSubscriptionAlert->markHandled();
            $output->writeln('First US subscription payment alert marked handled.');

            return self::SUCCESS;
        }

        return $this->firstUsSubscriptionAlert->deliver() ? self::SUCCESS : self::FAILURE;
    }
}
