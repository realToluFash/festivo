<?php

declare(strict_types=1);

namespace App\Domain\Billing\Command;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\StatusChangeEffects;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Throwable;

/** Daily: an organisation read-only for the catalogue's days moves to Free, with sc-581's switch-off and email. Nothing is deleted (sc-3937). */
#[AsCommand(name: 'app:billing:end-read-only', description: 'Move each organisation read-only past its time to Free')]
final readonly class EndReadOnlyCommand
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private PaymentProviderInterface $paymentProvider,
        private ProviderStates $providerStates,
        private StatusChangeEffects $statusChangeEffects,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $now = $this->clock->now();
        $moved = 0;

        foreach ($this->subscriptionRepository->findReadOnly() as $subscription) {
            $freeAt = $this->statusChangeEffects->freeAt($subscription);

            // A contract's read-only ends with its payment or its term (sc-613), never after the catalogue's days.
            if (null === $freeAt || $freeAt > $now || null !== $this->contractRepository->findRunningOf($subscription->getOrganisation()->getId())) {
                continue;
            }

            $id = $subscription->getId()->toRfc4122();

            try {
                $state = null === $subscription->getExternalRef() ? null : $this->paymentProvider->cancelNow($subscription);
            } catch (Throwable $exception) {
                $this->logger->error(Str\format('Billing: the provider did not cancel read-only subscription %s; the next run tries again.', $id), ['exception' => $exception]);

                continue;
            }

            if (null === $state) {
                $this->logger->critical(Str\format('Billing: read-only subscription %s has no provider state to cancel; support is to move it by hand.', $id));

                continue;
            }

            $label = Str\format('app:billing:end-read-only:%s:%s', $id, $now->format('Y-m-d'));

            if ($this->providerStates->apply($subscription, $state, ChangedBy::system($label, 'Read-only for the catalogue\'s days without payment.'))) {
                ++$moved;
            }
        }

        $io->writeln(Str\format('%d moved to Free.', $moved));

        return Command::SUCCESS;
    }
}
