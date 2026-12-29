<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Enum\GuestReply;
use Doctrine\DBAL\Connection;
use Psl\SecureRandom;
use Psl\Type;

/** The opaque payloads of one delivery's answer quick replies, on an invitation (sc-46343) or a reminder to answer (sc-187551), each bound to the number it went to. */
final readonly class WhatsAppAnswerButtons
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

    /**
     * `reminder` for any delivery but an invitation's, the only other that carries the buttons.
     *
     * @return ?array{guest: string, reply: GuestReply, reminder: bool}
     */
    public function tapped(string $reference, string $number): ?array
    {
        $row = $this->connection->fetchAssociative(<<<'SQL'
            SELECT recipient_id::text AS guest,
                   CASE WHEN whatsapp_no_reference = :reference THEN :no ELSE :maybe END AS reply,
                   type <> :invitation AS reminder
              FROM notification_deliveries
             WHERE address = :number AND (whatsapp_no_reference = :reference OR whatsapp_maybe_reference = :reference)
            SQL, ['reference' => $reference, 'number' => $number, 'no' => GuestReply::NotComing->value, 'maybe' => GuestReply::Maybe->value, 'invitation' => GuestMessageNotice::NAME]);

        return false === $row ? null : [
            'guest' => Type\string()->coerce($row['guest']),
            'reply' => GuestReply::from(Type\string()->coerce($row['reply'])),
            'reminder' => Type\bool()->coerce($row['reminder']),
        ];
    }
}
