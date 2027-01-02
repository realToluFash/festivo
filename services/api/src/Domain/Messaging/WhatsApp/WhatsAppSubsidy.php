<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Billing\Meter\Exception\Unpriced;
use App\Domain\Billing\Meter\WhatsAppPriceBook;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\WhatsAppCategory;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

final readonly class WhatsAppSubsidy
{
    public const int CAP_MICRO_DOLLARS = 50_000_000;

    public const string CAP_REACHED = 'The monthly WhatsApp tap reply subsidy cap has been reached.';

    public function __construct(
        private Connection $connection,
        private WhatsAppPriceBook $priceBook,
        private LoggerInterface $logger,
    ) {
    }

    public function reserve(string $delivery, Uuid $organisation, string $country, DateTimeImmutable $now): bool
    {
        $utc = $now->setTimezone(new DateTimeZone('UTC'));
        $month = $utc->format('Y-m');

        try {
            $cost = $this->priceBook->microDollarsPerMessage(WhatsAppCategory::Service, $country, $utc);
        } catch (Unpriced $gap) {
            $this->logger->warning('A WhatsApp tap reply could not be priced for subsidy.', ['country' => $country, 'exception_class' => $gap::class]);

            return false;
        }

        return $this->connection->transactional(function () use ($delivery, $organisation, $country, $utc, $month, $cost): bool {
            $this->connection->executeStatement(
                'INSERT INTO whatsapp_subsidy_months (month, cap_reached) VALUES (:month, FALSE) ON CONFLICT DO NOTHING',
                ['month' => $month],
            );
            $reached = $this->lockMonth($month);

            if ($reached || self::CAP_MICRO_DOLLARS <= Type\int()->coerce($this->connection->fetchOne(
                <<<'SQL'
                    SELECT COALESCE(SUM(COALESCE(s.cost_micro_dollars, s.reserved_micro_dollars)), 0)
                    FROM whatsapp_subsidised_messages s
                    LEFT JOIN notification_deliveries d ON d.id = s.delivery_id
                    WHERE s.month = :month
                      AND (s.cost_micro_dollars IS NOT NULL OR d.status IN (:pending, :sent))
                    SQL,
                ['month' => $month, 'pending' => NotificationDeliveryStatus::Pending->value, 'sent' => NotificationDeliveryStatus::Sent->value],
            ))) {
                return false;
            }

            return 1 === $this->connection->executeStatement(
                <<<'SQL'
                    INSERT INTO whatsapp_subsidised_messages
                        (delivery_id, organisation_id, country, month, reserved_at, reserved_micro_dollars)
                    VALUES (:delivery, :organisation, :country, :month, :now, :cost)
                    ON CONFLICT DO NOTHING
                    SQL,
                ['delivery' => $delivery, 'organisation' => $organisation->toRfc4122(), 'country' => $country, 'month' => $month, 'now' => $utc, 'cost' => $cost],
                ['now' => Types::DATETIME_IMMUTABLE],
            );
        });
    }

    public function hasReservation(string $delivery): bool
    {
        return false !== $this->connection->fetchOne(
            'SELECT 1 FROM whatsapp_subsidised_messages WHERE delivery_id = :id AND cost_micro_dollars IS NULL',
            ['id' => $delivery],
        );
    }

    public function release(string $delivery): void
    {
        $this->connection->executeStatement(
            'DELETE FROM whatsapp_subsidised_messages WHERE delivery_id = :id AND cost_micro_dollars IS NULL',
            ['id' => $delivery],
        );
    }

    public function report(string $delivery, bool $failed, ?WhatsAppCategory $category, bool $billable): void
    {
        if (!$failed && null === $category) {
            return;
        }

        $month = $this->connection->fetchOne('SELECT month FROM whatsapp_subsidised_messages WHERE delivery_id = :id', ['id' => $delivery]);

        if (false === $month) {
            return;
        }

        $month = Type\string()->coerce($month);
        $capTotal = $this->connection->transactional(function () use ($delivery, $failed, $category, $billable, $month): ?int {
            $reached = $this->lockMonth($month);
            $message = $this->connection->fetchAssociative(
                'SELECT country, reserved_at, cost_micro_dollars FROM whatsapp_subsidised_messages WHERE delivery_id = :id',
                ['id' => $delivery],
            );

            if (false === $message || (!$failed && null !== $message['cost_micro_dollars'])) {
                return null;
            }

            $cost = !$billable || $failed || null === $category ? 0 : $this->priceBook->microDollarsPerMessage(
                $category,
                Type\string()->coerce($message['country']),
                new DateTimeImmutable(Type\string()->coerce($message['reserved_at']), new DateTimeZone('UTC')),
            );
            $this->connection->executeStatement(
                'UPDATE whatsapp_subsidised_messages SET cost_micro_dollars = :cost, billed_category = :category WHERE delivery_id = :id',
                ['cost' => $cost, 'category' => $failed || !$billable ? null : $category?->value, 'id' => $delivery],
            );

            if ($reached || 0 === $cost) {
                return null;
            }

            $total = Type\int()->coerce($this->connection->fetchOne(
                'SELECT COALESCE(SUM(cost_micro_dollars), 0) FROM whatsapp_subsidised_messages WHERE month = :month',
                ['month' => $month],
            ));

            if ($total < self::CAP_MICRO_DOLLARS) {
                return null;
            }

            $this->connection->executeStatement('UPDATE whatsapp_subsidy_months SET cap_reached = TRUE WHERE month = :month', ['month' => $month]);

            return $total;
        });

        if (null !== $capTotal) {
            $this->logger->critical(self::CAP_REACHED, ['month' => $month, 'total_usd' => $capTotal / 1_000_000.0]);
        }
    }

    private function lockMonth(string $month): bool
    {
        return Type\bool()->coerce($this->connection->fetchOne(
            'SELECT cap_reached FROM whatsapp_subsidy_months WHERE month = :month FOR UPDATE',
            ['month' => $month],
        ));
    }
}
