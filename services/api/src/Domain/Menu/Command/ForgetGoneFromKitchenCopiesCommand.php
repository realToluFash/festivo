<?php

declare(strict_types=1);

namespace App\Domain\Menu\Command;

use App\Repository\KitchenCopyRepository;
use Doctrine\DBAL\Connection;
use Psl\Str;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

/** bin/docker-entrypoint runs it before the server: whoever an API that did not forget them removed, the one serving while a deploy migrates included, leaves the kitchen's copies before this one serves (sc-157623). */
#[AsCommand(name: 'app:kitchen-copies:forget-gone', description: 'Take out of every kitchen copy anybody no longer on its event, keeping the counts (sc-157623)')]
final readonly class ForgetGoneFromKitchenCopiesCommand
{
    public function __construct(
        private KitchenCopyRepository $kitchenCopyRepository,
        private Connection $connection,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        if (null === $this->connection->fetchOne("SELECT to_regclass('kitchen_copies')")) {
            $io->writeln('No kitchen copies yet: the schema is not migrated.');

            return Command::SUCCESS;
        }

        $io->writeln(Str\format('Took the people gone from their event out of %d kitchen copies.', $this->kitchenCopyRepository->forgetEveryoneGone()));

        return Command::SUCCESS;
    }
}
