<?php

declare(strict_types=1);

namespace App\Domain\Guest\Command;

use App\Domain\Guest\Reminder\CreditsWarningChecker;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Str;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Every five minutes, so a send the credits stop covering is warned about within 15 minutes of the change (sc-163882). */
#[AsCommand(name: 'app:credits-warnings:check', description: 'Warn whoever manages billing of each automatic send in the next 48 hours the credits cannot cover, and clear each warning that no longer stands (sc-163882)')]
final readonly class CheckCreditsWarningsCommand
{
    public function __construct(
        private CreditsWarningChecker $creditsWarningChecker,
        private LoggerInterface $logger,
        private EntityManagerInterface $entityManager,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $organisations = $this->creditsWarningChecker->organisations();

        foreach ($organisations as $id) {
            try {
                $this->creditsWarningChecker->check(Uuid::fromString($id));
            } catch (Throwable $failed) {
                $this->logger->error('The credits warnings of an organisation could not be checked.', ['organisationId' => $id, 'exception' => $failed]);
            } finally {
                $this->entityManager->clear();
            }
        }

        $io->writeln(Str\format('Checked the credits warnings of %d organisations.', Iter\count($organisations)));

        return Command::SUCCESS;
    }
}
