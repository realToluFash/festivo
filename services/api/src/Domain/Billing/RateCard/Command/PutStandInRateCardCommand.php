<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard\Command;

use App\Domain\Billing\RateCard\RateCardParser;
use App\Entity\WhatsAppRateCard;
use App\Repository\WhatsAppRateCardRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\File;
use Psl\Json;
use Psr\Clock\ClockInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\When;

/** Puts the stand-in card in force from its own date, which a load now could not (sc-149052). Registered on the local and QA stacks only; a second run changes nothing. */
#[When(env: 'dev')]
#[When(env: 'test')]
#[AsCommand(name: 'app:dev:whatsapp-rates', description: 'Put the stand-in WhatsApp rate card in force from 2026-10-01')]
final readonly class PutStandInRateCardCommand
{
    public const string EFFECTIVE_ON = '2026-10-01';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private WhatsAppRateCardRepository $whatsAppRateCardRepository,
        private ClockInterface $clock,
        #[Autowire('%kernel.project_dir%/config/billing/whatsapp-rates/stand-in.json')]
        private string $file,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $effectiveOn = new DateTimeImmutable(self::EFFECTIVE_ON . 'T00:00:00Z');

        if (null !== $this->whatsAppRateCardRepository->findOneEffectiveOn($effectiveOn)) {
            $io->writeln('A WhatsApp rate card is already effective on ' . self::EFFECTIVE_ON);

            return Command::SUCCESS;
        }

        $this->entityManager->persist(new WhatsAppRateCard(
            $effectiveOn,
            $effectiveOn,
            RateCardParser::markets(Json\decode(File\read('' === $this->file ? '.' : $this->file))),
            'A stand-in for the local and QA stacks. This is not Meta\'s card.',
            'sc-149052',
            $this->clock->now(),
        ));
        $this->entityManager->flush();

        $io->writeln('The stand-in WhatsApp rate card applies from ' . self::EFFECTIVE_ON);

        return Command::SUCCESS;
    }
}
