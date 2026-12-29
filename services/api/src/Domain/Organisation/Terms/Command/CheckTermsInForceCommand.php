<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Terms\Command;

use App\Domain\Organisation\Terms\TermsInForce;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** bin/docker-entrypoint runs it before the server: a malformed TERMS_EFFECTIVE_DATE throws while this is built, so the API never starts with it. */
#[AsCommand(
    name: 'app:terms-in-force:check',
    description: 'Fail, naming the setting, when TERMS_EFFECTIVE_DATE is neither empty nor a date',
)]
final readonly class CheckTermsInForceCommand
{
    public function __construct(
        private TermsInForce $termsInForce,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $io->writeln('Terms in force: ' . ($this->termsInForce->effectiveOn?->format('Y-m-d') ?? 'not published') . '.');

        return Command::SUCCESS;
    }
}
