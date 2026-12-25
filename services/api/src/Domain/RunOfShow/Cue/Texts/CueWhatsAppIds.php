<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Messaging\Interfaces\NumberWhatsAppIdsInterface;
use App\Domain\Messaging\WhatsApp\Identity\Model\WhatsAppUserId;
use App\Enum\NotificationChannel;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;

/** The WhatsApp ID each number on for cue texts was reached at (sc-206843), learnt from the receipts on those texts and never from its code's. A row goes with its number, by the foreign key, so an old text's receipt finds nothing to link. */
final readonly class CueWhatsAppIds implements NumberWhatsAppIdsInterface
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** The number is read from the sign-up: the sweep clears it from a delivery once charged. */
    public function sentAt(string $messageId, string $number): ?DateTimeImmutable
    {
        $sentAt = $this->connection->fetchOne(
            <<<'SQL'
                SELECT d.finished_at
                FROM notification_deliveries d
                JOIN cue_text_numbers n ON n.id = d.recipient_id
                WHERE d.provider_message_id = :provider AND d.channel = :whatsapp AND d.type IN (:types) AND d.finished_at IS NOT NULL
                  AND n.number = :number AND n.verified_at IS NOT NULL
                SQL,
            ['provider' => $messageId, 'whatsapp' => NotificationChannel::WhatsApp->value, 'types' => [CueTextNotice::NAME, CueCorrectionNotice::NAME], 'number' => $number],
            ['types' => ArrayParameterType::STRING],
        );

        return false === $sentAt ? null : new DateTimeImmutable(Type\string()->coerce($sentAt));
    }

    public function link(WhatsAppUserId $userId, string $messageId, string $number, DateTimeImmutable $sentAt): bool
    {
        // Locked, so the number is not erased between this read and the insert.
        $id = $this->connection->fetchOne(
            'SELECT n.id FROM cue_text_numbers n JOIN notification_deliveries d ON d.recipient_id = n.id WHERE d.provider_message_id = :provider AND n.number = :number FOR SHARE OF n',
            ['provider' => $messageId, 'number' => $number],
        );

        if (false === $id || $this->contradicted($userId, $number, $sentAt)) {
            return false;
        }

        $this->retireOlder($userId, $number, $sentAt);
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO cue_text_whatsapp_ids (number_id, portfolio, user_id, verified_sent_at)
                VALUES (:id, :portfolio, :user, :sent)
                ON CONFLICT (number_id, portfolio) DO UPDATE
                SET user_id = EXCLUDED.user_id, verified_sent_at = GREATEST(cue_text_whatsapp_ids.verified_sent_at, EXCLUDED.verified_sent_at)
                SQL,
            ['id' => $id, 'portfolio' => $userId->portfolio, 'user' => $userId->id, 'sent' => $sentAt],
            ['sent' => Types::DATETIME_IMMUTABLE],
        );

        return true;
    }

    public function numbersOf(WhatsAppUserId $userId): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT DISTINCT n.number FROM cue_text_whatsapp_ids i JOIN cue_text_numbers n ON n.id = i.number_id WHERE i.portfolio = :portfolio AND i.user_id = :user ORDER BY n.number',
            ['portfolio' => $userId->portfolio, 'user' => $userId->id],
        ));
    }

    public function retireOlder(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE cue_text_whatsapp_ids i
                SET user_id = NULL, verified_sent_at = :before
                FROM cue_text_numbers n
                WHERE n.id = i.number_id AND i.portfolio = :portfolio AND i.verified_sent_at < :sent
                  AND i.user_id IS NOT NULL AND (i.user_id = :user) <> (n.number = :number)
                SQL,
            ['before' => $sentAt->modify('-1 second'), 'sent' => $sentAt, 'portfolio' => $userId->portfolio, 'user' => $userId->id, 'number' => $number],
            ['before' => Types::DATETIME_IMMUTABLE, 'sent' => Types::DATETIME_IMMUTABLE],
        );
    }

    public function changed(?WhatsAppUserId $previous, WhatsAppUserId $current, ?string $number, DateTimeImmutable $at): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO cue_text_whatsapp_ids (number_id, portfolio, user_id, verified_sent_at)
                SELECT n.id, CAST(:portfolio AS varchar), NULL, CAST(:at AS timestamp)
                FROM cue_text_numbers n
                LEFT JOIN cue_text_whatsapp_ids i ON i.number_id = n.id AND i.portfolio = :portfolio
                WHERE n.number = :number OR i.user_id IN (:previous, :current)
                ON CONFLICT (number_id, portfolio) DO UPDATE
                SET user_id = NULL, verified_sent_at = GREATEST(cue_text_whatsapp_ids.verified_sent_at, EXCLUDED.verified_sent_at)
                WHERE cue_text_whatsapp_ids.user_id = :previous OR cue_text_whatsapp_ids.verified_sent_at <= EXCLUDED.verified_sent_at
                SQL,
            ['portfolio' => $current->portfolio, 'at' => $at, 'number' => $number, 'previous' => $previous?->id, 'current' => $current->id],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
    }

    private function contradicted(WhatsAppUserId $userId, string $number, DateTimeImmutable $sentAt): bool
    {
        return false !== $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1
                FROM cue_text_whatsapp_ids i
                JOIN cue_text_numbers n ON n.id = i.number_id
                WHERE i.portfolio = :portfolio AND i.verified_sent_at >= :sent
                  AND ((i.user_id = :user AND n.number <> :number) OR (i.user_id IS DISTINCT FROM :user AND n.number = :number))
                LIMIT 1
                SQL,
            ['portfolio' => $userId->portfolio, 'sent' => $sentAt, 'user' => $userId->id, 'number' => $number],
            ['sent' => Types::DATETIME_IMMUTABLE],
        );
    }
}
