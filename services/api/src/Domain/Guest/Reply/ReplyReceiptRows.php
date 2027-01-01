<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reply;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Entity\Guest;
use App\Enum\NotificationAudienceKind;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Psl\Vec;

/** A guest's reply receipts as the hosts see them with that guest (sc-4328): one per receipt that fell due, sent or not, newest first, in sc-3942's states and reasons. None while one waits, since it has no delivery until it goes. */
final readonly class ReplyReceiptRows
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return list<array{id: string, state: string, reason: ?string, code: ?string, at: ?string}> */
    public function of(Guest $guest): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT id, status, not_sent_reason, channel, provider_report, provider_code, provider_reported_at, finished_at, created_at
                FROM notification_deliveries
                WHERE type = :type AND split_part(source_id, ':', 1) = :guest AND recipient_kind = :kind AND recipient_id = :guest AND collapsed_into IS NULL
                ORDER BY created_at DESC, id DESC
                SQL,
            ['type' => ReplyReceipt::NAME, 'kind' => NotificationAudienceKind::Guest->value, 'guest' => $guest->getId()->toRfc4122()],
        );

        return Vec\map($rows, static function (array $row): array {
            [$state, $reason] = GuestMessageSerialiser::state($row);

            return [
                'id' => Type\string()->coerce($row['id']),
                'state' => $state,
                'reason' => $reason,
                'code' => Type\nullable(Type\string())->coerce($row['provider_code']),
                'at' => GuestMessageSerialiser::moment($row['provider_reported_at'] ?? $row['finished_at'] ?? $row['created_at']),
            ];
        });
    }
}
