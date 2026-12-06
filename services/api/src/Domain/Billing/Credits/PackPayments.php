<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Entity\CreditPackPurchase;
use App\Enum\CreditLedgerKind;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Type;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** The provider's word on a pack (sc-3932), from its webhook and never from the browser. */
final readonly class PackPayments
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private CreditLedger $creditLedger,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * The provider's "credit pack paid": one bought line, however often it is delivered, and the account's held messages are tried at once.
     *
     * @return bool whether credits were added now
     */
    public function paid(string $transactionId, Uuid $organisationId, int $credits, DateTimeImmutable $at): bool
    {
        $subscription = $this->subscriptionRepository->findOneBy(['organisation' => $organisationId]);

        if (null === $subscription) {
            $this->logger->error('A credit pack was paid for an organisation Soirely does not hold.', ['transactionId' => $transactionId]);

            return false;
        }

        $account = $subscription->getBillingAccount();
        $purchase = $this->entityManager->find(CreditPackPurchase::class, $transactionId);
        $purchase?->paid($at);

        $added = $this->creditLedger->write($account->getId(), $organisationId, CreditLedgerKind::Bought, $credits, 'bought/' . $transactionId, $at);
        $this->entityManager->flush();

        if ($added) {
            $this->tryHeld($account->getId());
        }

        return $added;
    }

    public function failed(string $transactionId, DateTimeImmutable $at): void
    {
        $this->entityManager->find(CreditPackPurchase::class, $transactionId)?->failed($at);
        $this->entityManager->flush();
    }

    /** What waits for credits on any of the account's organisations is due now, still in the order it was held. */
    private function tryHeld(Uuid $accountId): void
    {
        $organisations = Type\vec(Type\string())->coerce($this->entityManager->getConnection()->fetchFirstColumn('SELECT organisation_id FROM subscriptions WHERE billing_account_id = :account', ['account' => $accountId->toRfc4122()]));

        if ([] === $organisations) {
            return;
        }

        // Due from when each was added, so the worker's order by due time still tries them in the order they were held.
        $this->entityManager->getConnection()->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET next_attempt_at = LEAST(d.next_attempt_at, d.created_at)
                FROM scheduled_notifications s
                LEFT JOIN events e ON e.id = s.event_id
                WHERE s.id = d.scheduled_notification_id
                  AND d.held = :credits AND d.status = :pending
                  AND COALESCE(s.organisation_id, e.organisation_id) IN (:organisations)
                SQL,
            ['credits' => NotificationHold::Credits->value, 'pending' => NotificationDeliveryStatus::Pending->value, 'organisations' => $organisations],
            ['organisations' => ArrayParameterType::STRING],
        );
    }
}
