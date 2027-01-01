<?php

declare(strict_types=1);

namespace App\Domain\Billing\Command;

use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Model\SubscriptionState;
use App\Domain\Billing\Model\UnconfirmedPurchase;
use App\Domain\Billing\ProviderStates;
use App\Domain\Billing\StatusChangeEffects;
use App\Entity\Subscription;
use App\Enum\SubscriptionStatus;
use App\Repository\ContractRepository;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Daily: an organisation read-only for the catalogue's days moves to Free, with sc-581's switch-off and email. Nothing is deleted (sc-3937). One the provider has been paid for since is active again instead, and never cancelled (sc-220506). A purchase never paid for is cancelled at the provider, and the organisation stays as it is (sc-220799). */
#[AsCommand(name: 'app:billing:end-read-only', description: 'Move each organisation read-only past its time to Free')]
final readonly class EndReadOnlyCommand
{
    public function __construct(
        private SubscriptionRepository $subscriptionRepository,
        private ContractRepository $contractRepository,
        private PaymentProviderInterface $paymentProvider,
        private ProviderStates $providerStates,
        private StatusChangeEffects $statusChangeEffects,
        private EntityManagerInterface $entityManager,
        private ManagerRegistry $managerRegistry,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    public function __invoke(SymfonyStyle $io): int
    {
        $now = $this->clock->now();
        $moved = 0;

        foreach (Vec\map($this->subscriptionRepository->findAwaitingPayment(), static fn (Subscription $subscription): Uuid => $subscription->getId()) as $id) {
            try {
                $moved += $this->settle($id, $now) ? 1 : 0;
            } catch (Throwable $exception) {
                $this->logger->error(Str\format('Billing: read-only subscription %s was not settled with the provider; the next run tries again.', $id->toRfc4122()), ['exception' => $exception]);

                // A failed transaction closes the manager, and the organisations after this one still need it.
                if (!$this->entityManager->isOpen()) {
                    $this->managerRegistry->resetManager();
                }
            }
        }

        $io->writeln(Str\format('%d moved to Free.', $moved));

        return Command::SUCCESS;
    }

    /** @return bool whether it moved to Free */
    private function settle(Uuid $id, DateTimeImmutable $now): bool
    {
        $subscription = $this->subscriptionRepository->find($id);

        if (null === $subscription) {
            return false;
        }

        // The webhook may have moved it since the list was read, while the provider was asked about another.
        $this->entityManager->refresh($subscription);
        $label = Str\format('app:billing:end-read-only:%s:%s', $id->toRfc4122(), $now->format('Y-m-d'));
        $held = UnconfirmedPurchase::of($subscription);

        if (null !== $held) {
            $this->settlePurchase($subscription, $held, $label, $now);

            return false;
        }

        $since = $subscription->getReadOnlySince();
        $freeAt = $this->statusChangeEffects->freeAt($subscription);

        // A contract's read-only ends with its payment or its term (sc-613), never after the catalogue's days.
        if (SubscriptionStatus::ReadOnly !== $subscription->getStatus() || null === $since || null === $freeAt || null !== $this->contractRepository->findRunningOf($subscription->getOrganisation()->getId())) {
            return false;
        }

        if ($this->paymentProvider->paidSince($subscription, $since)) {
            $this->restore($subscription, $this->paymentProvider->subscriptionState($subscription), $label);

            return false;
        }

        if ($freeAt > $now) {
            return false;
        }

        return $this->cancel($subscription, ChangedBy::system($label, 'Read-only for the catalogue\'s days without payment.'));
    }

    private function settlePurchase(Subscription $subscription, UnconfirmedPurchase $held, string $label, DateTimeImmutable $now): void
    {
        $state = $this->paymentProvider->subscriptionState($subscription);

        // Its webhook was lost, and the provider refuses to cancel it a second time.
        if (SubscriptionStatus::Cancelled === $state?->status) {
            $this->providerStates->apply($subscription, $state, ChangedBy::system($label, 'The provider ended a purchase never paid for.'));

            return;
        }

        if ($this->paymentProvider->paidSince($subscription, $held->since)) {
            $this->restore($subscription, $state, $label);

            return;
        }

        $endsAt = $this->statusChangeEffects->purchaseEndsAt($held);

        if (null !== $endsAt && $endsAt <= $now) {
            $this->cancel($subscription, ChangedBy::system($label, 'Bought and never paid for.'));
        }
    }

    private function cancel(Subscription $subscription, ChangedBy $by): bool
    {
        $state = null === $subscription->getExternalRef() ? null : $this->paymentProvider->cancelNow($subscription);

        if (null === $state) {
            $this->logger->critical(Str\format('Billing: subscription %s has no provider state to cancel; support is to move it by hand.', $subscription->getId()->toRfc4122()));

            return false;
        }

        return $this->providerStates->apply($subscription, $state, $by);
    }

    /** A renewal that failed after the payment is then past due or read-only from today, not from the old date. */
    private function restore(Subscription $subscription, ?SubscriptionState $held, string $label): void
    {
        $this->entityManager->wrapInTransaction(function () use ($subscription, $held, $label): void {
            $this->entityManager->refresh($subscription, LockMode::PESSIMISTIC_WRITE);

            if ($this->providerStates->paid($subscription, ChangedBy::system($label . ':paid', 'The provider has taken a payment since it became read-only.')) && null !== $held && SubscriptionStatus::Active !== $held->status) {
                $this->providerStates->apply($subscription, $held, ChangedBy::system($label, 'The provider\'s standing after that payment.'));
            }
        });
    }
}
