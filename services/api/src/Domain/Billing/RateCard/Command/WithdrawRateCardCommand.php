<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard\Command;

use App\Domain\Billing\RateCard\EffectiveDate;
use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use App\Domain\Billing\RateCard\RateCardKeeper;
use App\Repository\WhatsAppRateCardRepository;
use Psl\Str;
use Symfony\Component\Console\Attribute\Argument;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'app:whatsapp-rates:withdraw',
    description: 'Staff: take back a WhatsApp rate card that is not yet in force, audited (sc-149052). One that is or was in force is never edited or deleted.',
)]
final readonly class WithdrawRateCardCommand
{
    public function __construct(
        private RateCardKeeper $rateCardKeeper,
        private WhatsAppRateCardRepository $whatsAppRateCardRepository,
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Argument(description: 'The card\'s effective date, such as 2027-01-01')]
        string $effectiveDate,
        #[Option(description: 'The member of staff withdrawing it, as the audit trail records them')]
        string $agent = '',
        #[Option(description: 'Why, as the audit trail records it')]
        string $reason = '',
    ): int {
        try {
            $card = $this->whatsAppRateCardRepository->findOneEffectiveOn(EffectiveDate::of($effectiveDate))
                ?? throw new RateCardRefused(Str\format('No card is effective on %s.', $effectiveDate));
            $this->rateCardKeeper->withdraw($card, $reason, $agent);
        } catch (RateCardRefused $e) {
            $io->error($e->getMessage());

            return Command::FAILURE;
        }

        $io->success(Str\format('The WhatsApp rate card effective %s is withdrawn.', $effectiveDate));

        return Command::SUCCESS;
    }
}
