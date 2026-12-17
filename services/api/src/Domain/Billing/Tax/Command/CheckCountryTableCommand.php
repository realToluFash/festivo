<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Command;

use App\Domain\Billing\Tax\CountryTable;
use Closure;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;

#[AsCommand(
    name: 'app:billing-countries:check',
    description: 'Validate the billing country and pricing tier configuration',
)]
final readonly class CheckCountryTableCommand
{
    /** @param Closure(): CountryTable $loadCountryTable */
    public function __construct(
        #[AutowireServiceClosure(CountryTable::class)]
        private Closure $loadCountryTable,
    ) {
    }

    public function __invoke(): int
    {
        ($this->loadCountryTable)();

        return Command::SUCCESS;
    }
}
