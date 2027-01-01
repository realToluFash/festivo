<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Billing;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Entity\BillingAccount;
use App\Entity\CatalogueVersion;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Enum\BillingInterval;
use App\Enum\CataloguePart;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Repository\SupportOverrideRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\Persistence\ManagerRegistry;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\Clock\MockClock;

final class SubscriptionChangerTest extends TestCase
{
    private const array PURCHASED_PRICE = ['country' => 'NG', 'currency' => 'USD', 'month' => 2500, 'year' => 25000];

    #[Test]
    public function aRenewalWithoutItemsKeepsThePurchasedPrice(): void
    {
        $subscription = $this->applyPaddleUpdate([]);

        self::assertSame(self::PURCHASED_PRICE, $subscription->getPurchasedPrice());
    }

    #[Test]
    public function aNewIntervalWithoutPriceMetadataClearsThePurchasedPrice(): void
    {
        $subscription = $this->applyPaddleUpdate([
            'billing_cycle' => ['interval' => 'year'],
            'items' => [['price' => ['custom_data' => null]]],
        ]);

        self::assertNull($subscription->getPurchasedPrice());
    }

    /** @param array<string, mixed> $fields */
    private function applyPaddleUpdate(array $fields): Subscription
    {
        $boughtAt = new DateTimeImmutable('2027-01-31T09:00:00Z');
        $clock = new MockClock('2027-02-28T09:00:00Z');
        $subscription = new Subscription(
            new Organisation('Ire Events', 'NG', 'USD', 'Africa/Lagos', 'owner@ire.events', 'en'),
            new BillingAccount('owner@ire.events', 'USD', 'NG'),
            Plan::Solo,
            new CatalogueVersion(CataloguePart::Plans, 'Original catalogue', [], 'For this test', 'Ada at Soirely', $boughtAt, $boughtAt),
            SubscriptionStatus::Active,
            SubscriptionSource::Paddle,
            $boughtAt,
        );
        $subscription->changeBillingInterval(BillingInterval::Month);
        $subscription->setPurchasedPrice(self::PURCHASED_PRICE);

        $manager = $this->createStub(EntityManagerInterface::class);
        $manager->method('wrapInTransaction')->willReturnCallback(static fn (callable $work): mixed => $work());
        $registry = $this->createStub(ManagerRegistry::class);
        $cache = new ArrayAdapter();
        $changer = new SubscriptionChanger($manager, $clock, new Entitlements(
            new SubscriptionRepository($registry),
            new SupportOverrideRepository($registry),
            $cache,
            new Catalogue(new CatalogueVersionRepository($registry), $cache, $clock),
            $clock,
        ));
        $state = new PaddleSubscriptions()->state($fields + [
            'id' => 'sub_1',
            'status' => 'active',
            'custom_data' => ['plan' => 'solo'],
            'current_billing_period' => null,
        ]) ?? self::fail('Expected a Paddle subscription state.');

        $changer->apply($subscription, $state, ChangedBy::system('evt_updated', 'Paddle subscription update'));

        return $subscription;
    }
}
