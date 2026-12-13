<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Once credits are added to an account, what waits for credits on any of its organisations is due now (sc-3932). */
final readonly class HeldForCredits
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function release(Uuid $accountId): void
    {
        $organisations = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn('SELECT organisation_id FROM subscriptions WHERE billing_account_id = :account', ['account' => $accountId->toRfc4122()]));

        if ([] === $organisations) {
            return;
        }

        // Due from when each was added, so the worker's order by due time still tries them in the order they were held.
        $this->connection->executeStatement(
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
