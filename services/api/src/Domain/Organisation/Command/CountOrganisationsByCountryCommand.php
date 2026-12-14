<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Command;

use App\Domain\Organisation\Countries\OrganisationsByCountry;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:organisations-by-country:count', description: 'Count organisations and contracts by billing country, and log a critical line for a country legal has not read at 5 organisations or 1 contract (sc-158866)')]
final readonly class CountOrganisationsByCountryCommand
{
    public function __construct(
        private OrganisationsByCountry $organisationsByCountry,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        foreach ($this->organisationsByCountry->count() as $count) {
            $io->writeln(Str\format('%s: %d organisations, %d contracts.', $count->countryCode, $count->organisations, $count->contracts));
        }

        return Command::SUCCESS;
    }
}
