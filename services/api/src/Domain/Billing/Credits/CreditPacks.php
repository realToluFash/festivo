<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Catalogue\Model\CreditPack;
use App\Domain\Billing\Interfaces\PaymentProviderInterface;
use App\Domain\Billing\Tax\CountryTable;
use App\Entity\CreditPackPurchase;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\Plan;
use App\Http\Exception\ApiException;
use App\Repository\SubscriptionRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Throwable;

/** Credit packs (sc-3932): sold from the catalogue through the provider's hosted checkout, and added to the ledger once, on the provider's word that the pack was paid. */
final readonly class CreditPacks
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private Catalogue $catalogue,
        private CountryTable $countryTable,
        private PaymentProviderInterface $paymentProvider,
        private ClockInterface $clock,
    ) {
    }

    /** Whether packs are sold to it: not on Free in a country plans are not sold in, where the provider cannot sell one either (sc-3940). */
    public function soldTo(Subscription $subscription): bool
    {
        return Plan::Free !== $subscription->getPlan() || $this->countryTable->of($subscription->getBillingAccount()->getCountryCode())->sold;
    }

    /** @return list<array{credits: int, price: int}> each pack in the account's currency, smallest first; none where packs are not sold */
    public function offered(Subscription $subscription): array
    {
        if (!$this->soldTo($subscription)) {
            return [];
        }

        $currency = $subscription->getBillingAccount()->getCurrency();
        $offered = [];

        foreach ($this->catalogue->unitCosts()->packs as $pack) {
            $price = $pack->price($currency);

            if (null !== $price) {
                $offered[] = ['credits' => $pack->credits, 'price' => $price];
            }
        }

        return $offered;
    }

    /** @return string the provider's transaction, for its hosted checkout */
    public function open(Uuid $organisationId, int $credits, ?User $by): string
    {
        $subscription = $this->subscriptionRepository->findCurrentOf($organisationId);

        if (!$this->soldTo($subscription)) {
            throw new ApiException(ErrorCode::PlanChangeUnavailable, 'billing.packs_not_sold_here');
        }

        $pack = $this->catalogue->unitCosts()->pack($credits);
        $price = $pack?->price($subscription->getBillingAccount()->getCurrency());

        if (null === $pack || null === $price) {
            throw new ApiException(ErrorCode::PlanNotPriced, 'billing.pack_not_priced');
        }

        $transactionId = $this->provider(fn (): string => $this->paymentProvider->packCheckout($subscription, $pack, $price));
        $this->entityManager->persist(new CreditPackPurchase($transactionId, $subscription->getBillingAccount(), $subscription->getOrganisation(), $by, $pack->credits, $this->clock->now()));
        $this->entityManager->flush();

        return $transactionId;
    }

    private function provider(callable $call): string
    {
        try {
            return Type\string()->coerce($call());
        } catch (ApiException $refused) {
            throw $refused;
        } catch (Throwable $exception) {
            throw new ApiException(ErrorCode::ServiceUnavailable, previous: $exception);
        }
    }

    public function pack(int $credits): ?CreditPack
    {
        return $this->catalogue->unitCosts()->pack($credits);
    }
}
