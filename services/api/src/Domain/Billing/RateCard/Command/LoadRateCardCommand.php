<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard\Command;

use App\Domain\Billing\RateCard\EffectiveDate;
use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use App\Domain\Billing\RateCard\RateCardKeeper;
use App\Domain\Billing\RateCard\RateCardParser;
use App\Entity\WhatsAppRateCard;
use DateTimeInterface;
use Psl\File;
use Psl\File\Exception\ExceptionInterface as FileException;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use RuntimeException;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:whatsapp-rates:load',
    description: 'Staff: load one of Meta\'s WhatsApp rate cards from a house file, audited (sc-149052). `config/billing/whatsapp-rates/stand-in.json` shows the file\'s shape.',
)]
final readonly class LoadRateCardCommand
{
    public function __construct(
        private RateCardKeeper $rateCardKeeper,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The JSON file holding every market')]
        string $file,
        #[Argument(description: 'The date Meta gives the card, such as 2027-01-01')]
        string $effectiveDate,
        #[Option(description: 'The member of staff loading it, as the audit trail records them')]
        string $agent = '',
        #[Option(description: 'Meta\'s card date and where the figures came from, as the audit trail records it')]
        string $note = '',
        #[Option(description: 'Run every check, print the markets, and load and record nothing')]
        bool $dryRun = false,
    ): int {
        if ('' === $file) {
            $io->error('Give a JSON file and an effective date.');

            return Command::INVALID;
        }

        try {
            $effectiveOn = EffectiveDate::of($effectiveDate);
            $terms = self::decoded($file);
            $card = $dryRun ? $this->rateCardKeeper->read($terms, $effectiveOn) : $this->rateCardKeeper->load($terms, $effectiveOn, $note, $agent);
        } catch (RateCardRefused|FileException|RuntimeException $e) {
            $io->error($e->getMessage());

            return Command::FAILURE;
        }

        if ($dryRun) {
            self::markets($io, $card);
        }

        // Not a success block, which would break the line staff read the date off.
        $io->writeln(Str\format(
            'The WhatsApp rate card effective %s %s %s',
            $card->getEffectiveOn()->format('Y-m-d'),
            $dryRun ? 'would be loaded and apply from' : 'is loaded and applies from',
            $card->getAppliesFrom()->format(DateTimeInterface::ATOM),
        ));

        return Command::SUCCESS;
    }

    /** @param non-empty-string $file */
    private static function decoded(string $file): mixed
    {
        $read = File\read($file);

        try {
            return Json\decode($read);
        } catch (Json\Exception\DecodeException) {
            throw new RateCardRefused(Str\format('%s is not valid JSON.', $file));
        }
    }

    private static function markets(SymfonyStyle $io, WhatsAppRateCard $card): void
    {
        [$markets, $countries] = [0, 0];

        foreach ($card->getMarkets() as $market) {
            if (RateCardParser::OTHER === $market['name']) {
                $io->writeln('Other: names none');

                continue;
            }

            $named = Iter\count($market['countries']);
            $io->writeln(Str\format('%s: %d %s', $market['name'], $named, 1 === $named ? 'country' : 'countries'));
            ++$markets;
            $countries += $named;
        }

        $io->writeln(Str\format('%d %s naming %d %s, plus Other', $markets, 1 === $markets ? 'market' : 'markets', $countries, 1 === $countries ? 'country' : 'countries'));
    }
}
