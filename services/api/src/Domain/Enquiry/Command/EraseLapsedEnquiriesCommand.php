<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Command;

use App\Domain\Enquiry\EnquiryRetention;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(name: 'app:erase-lapsed-enquiries', description: 'Erase the client\'s details from each Lost or Open enquiry unchanged for 12 months, keeping what the counts read (sc-31235)')]
final readonly class EraseLapsedEnquiriesCommand
{
    public function __construct(
        private EnquiryRetention $enquiryRetention,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln(Str\format('Erased the client\'s details from %d enquiries.', $this->enquiryRetention->eraseDue()));

        return Command::SUCCESS;
    }
}
