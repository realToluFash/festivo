<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use App\Domain\Billing\Credits\PackAdjustments;
use App\Domain\Billing\Credits\PackPayments;
use App\Entity\CreditPackAdjustment;
use App\Entity\CreditPackPurchase;
use App\Entity\Organisation;
use App\Enum\CreditPackAdjustmentAction;
use App\Repository\SubscriptionRepository;
use App\Tests\Double\BeforeStatement;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Clock\Clock;

/**
 * @property Organisation $organisation
 *
 * @phpstan-require-extends \App\Tests\ApiTestCase
 */
trait RefundsCreditPacks
{
    /** A pack of 1,000 credits, paid for. */
    private function pack(string $transactionId): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $organisation = $entityManager->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $account = self::service(SubscriptionRepository::class)->findCurrentOf($organisation->getId())->getBillingAccount();
        $now = Clock::get()->now();
        $entityManager->wrapInTransaction(static function () use ($entityManager, $transactionId, $account, $organisation, $now): void {
            $entityManager->persist(new CreditPackPurchase($transactionId, $account, $organisation, null, 1000, $now));
            $entityManager->flush();
            self::service(PackPayments::class)->paid($transactionId, $now);
        });
    }

    private function takeBackPack(string $transactionId, CreditPackAdjustmentAction $action = CreditPackAdjustmentAction::Refund): void
    {
        self::service(EntityManagerInterface::class)->wrapInTransaction(static function () use ($transactionId, $action): void {
            self::service(PackAdjustments::class)->hear(new CreditPackAdjustment('adj_' . $transactionId, $transactionId, $action, false, 'NGN', 900, 0, 'NGN', 900, 0, Clock::get()->now()));
        });
    }

    /** The pack is refunded once the next message has set its credits aside, and before it is handed to its channel. */
    private function takeBackPackBeforeTheNextHandOff(string $transactionId): void
    {
        $before = self::service(BeforeStatement::class);
        $before->statement = 'SELECT organisation_id, billing_account_id FROM usage_reservations WHERE id';
        $before->happens = fn () => $this->takeBackPack($transactionId);
    }
}
