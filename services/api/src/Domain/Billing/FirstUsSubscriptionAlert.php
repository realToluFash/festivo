<?php

declare(strict_types=1);

namespace App\Domain\Billing;

use App\Domain\Billing\Interfaces\OwnerAlertSenderInterface;
use App\Entity\Organisation;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Psr\Log\LoggerInterface;
use Throwable;

final readonly class FirstUsSubscriptionAlert
{
    public function __construct(
        private Connection $connection,
        private OwnerAlertSenderInterface $ownerAlertSender,
        private LoggerInterface $logger,
    ) {
    }

    public function record(Organisation $organisation, DateTimeImmutable $paymentAt): bool
    {
        if ('US' !== $organisation->getCountryCode() || !$this->ownerAlertSender->enabled()) {
            return false;
        }

        return 1 === $this->connection->executeStatement(
            'INSERT INTO first_us_subscription_alerts (singleton, payment_date) VALUES (TRUE, :date) ON CONFLICT (singleton) DO NOTHING',
            ['date' => $paymentAt->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d')],
        );
    }

    public function deliver(): bool
    {
        if (!$this->ownerAlertSender->enabled()) {
            return true;
        }

        try {
            $delivered = $this->connection->transactional(function (Connection $connection): bool {
                $pending = $connection->fetchAssociative('SELECT payment_date, event_id FROM first_us_subscription_alerts WHERE NOT handled FOR UPDATE SKIP LOCKED');

                if (false === $pending) {
                    return true;
                }

                $paymentDate = Type\string()->coerce($pending['payment_date']);
                $eventId = Type\string()->coerce($pending['event_id']);

                if (!$this->ownerAlertSender->send('First paid subscription from a US organisation on ' . $paymentDate . ' (UTC). See sc-201497.', $eventId)) {
                    return false;
                }

                $connection->executeStatement('UPDATE first_us_subscription_alerts SET handled = TRUE');

                return true;
            });
        } catch (Throwable) {
            $delivered = false;
        }

        if (!$delivered) {
            $this->logger->warning('The first US subscription payment alert is pending and will be retried.');
        }

        return $delivered;
    }

    public function markHandled(): void
    {
        $this->connection->executeStatement(
            'INSERT INTO first_us_subscription_alerts (singleton, handled) VALUES (TRUE, TRUE) ON CONFLICT (singleton) DO UPDATE SET handled = TRUE WHERE NOT first_us_subscription_alerts.handled',
        );
    }
}
