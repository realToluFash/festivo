<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Enum\GuestReply;
use Doctrine\DBAL\Connection;
use Psl\SecureRandom;
use Psl\Type;

final readonly class WhatsAppInvitationButtons
{
    public function __construct(private Connection $connection)
    {
    }

    /** @return list<string> */
    public function references(string $delivery): array
    {
        $row = $this->connection->fetchAssociative(<<<'SQL'
            UPDATE notification_deliveries
               SET whatsapp_no_reference = COALESCE(whatsapp_no_reference, :no),
                   whatsapp_maybe_reference = COALESCE(whatsapp_maybe_reference, :maybe)
             WHERE id = :delivery
             RETURNING whatsapp_no_reference, whatsapp_maybe_reference
            SQL, ['delivery' => $delivery, 'no' => \bin2hex(SecureRandom\bytes(16)), 'maybe' => \bin2hex(SecureRandom\bytes(16))]);
        $references = Type\shape(['whatsapp_no_reference' => Type\string(), 'whatsapp_maybe_reference' => Type\string()])->coerce($row);

        return [$references['whatsapp_no_reference'], $references['whatsapp_maybe_reference']];
    }

    /** @return ?array{guest: string, reply: GuestReply} */
    public function tapped(string $reference, string $number): ?array
    {
        $row = $this->connection->fetchAssociative(<<<'SQL'
            SELECT recipient_id::text AS guest, CASE WHEN whatsapp_no_reference = :reference THEN :no ELSE :maybe END AS reply
              FROM notification_deliveries
             WHERE address = :number AND (whatsapp_no_reference = :reference OR whatsapp_maybe_reference = :reference)
            SQL, ['reference' => $reference, 'number' => $number, 'no' => GuestReply::NotComing->value, 'maybe' => GuestReply::Maybe->value]);

        return false === $row ? null : [
            'guest' => Type\string()->coerce($row['guest']),
            'reply' => GuestReply::from(Type\string()->coerce($row['reply'])),
        ];
    }
}
