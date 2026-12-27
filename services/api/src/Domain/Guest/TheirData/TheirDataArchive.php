<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Domain\Guest\Export\CsvFile;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Entity\Organisation;
use App\Enum\GuestChannel;
use App\Enum\NotificationAudienceKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use ZipArchive;

/** Everything held on the records a request covers (sc-30193), as one JSON file and a CSV file per table in one .zip; every time in UTC, ISO 8601. */
final readonly class TheirDataArchive
{
    private const array GUEST_COLUMNS = ['id', 'event_id', 'event_name', 'event_date', 'event_deleted', 'host_id', 'full_name', 'greet_as', 'email', 'mobile', 'whatsapp_id', 'reply', 'replied_at', 'arrived_at', 'other_allergy', 'other_diet', 'other_access', 'private_note', 'added_at'];

    private const array NEED_COLUMNS = ['guest_id', 'kind', 'code'];

    private const array DELIVERY_COLUMNS = ['id', 'guest_id', 'event_id', 'type', 'channel', 'address', 'status', 'not_sent_reason', 'provider_report', 'provider_reported_at', 'queued_at', 'finished_at'];

    private const array OPT_OUT_COLUMNS = ['channel', 'address', 'how', 'at'];

    private const array WHATSAPP_CONSENT_COLUMNS = ['guest_id', 'recorded_at', 'source', 'how', 'label', 'line', 'language'];

    public function __construct(
        private Connection $connection,
        private GuestSuppressions $guestSuppressions,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<string> $recordIds */
    public function write(Organisation $organisation, array $recordIds, string $zipPath): void
    {
        $tables = $this->tables($organisation, $recordIds);
        $zip = new ZipArchive();

        if (true !== $zip->open($zipPath, ZipArchive::OVERWRITE)) {
            throw new RuntimeException('The archive could not be opened for writing.');
        }

        $zip->addFromString('their-data.json', Json\encode(['exportedAt' => self::utc($this->clock->now()), ...$tables], pretty: true));

        foreach ($tables as $name => $rows) {
            $columns = match ($name) {
                'guests' => self::GUEST_COLUMNS,
                'needs' => self::NEED_COLUMNS,
                'messages' => self::DELIVERY_COLUMNS,
                'opt_outs' => self::OPT_OUT_COLUMNS,
                'whatsapp_consents' => self::WHATSAPP_CONSENT_COLUMNS,
            };
            $zip->addFromString(Str\format('%s.csv', $name), CsvFile::of([
                $columns,
                ...Vec\map($rows, static fn (array $row): array => Vec\map($columns, static fn (string $column): string => self::cell($row[$column] ?? null))),
            ]));
        }

        if (!$zip->close()) {
            throw new RuntimeException('The archive could not be written.');
        }
    }

    /**
     * @param list<string> $recordIds
     *
     * @return array{guests: list<array<string, mixed>>, needs: list<array<string, mixed>>, messages: list<array<string, mixed>>, opt_outs: list<array<string, mixed>>, whatsapp_consents: list<array<string, mixed>>}
     */
    private function tables(Organisation $organisation, array $recordIds): array
    {
        $ids = ['ids' => ArrayParameterType::STRING];
        $guests = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.event_id, e.name AS event_name, to_char(e.starts_at, 'YYYY-MM-DD') AS event_date, e.deleted_at IS NOT NULL AS event_deleted, g.host_id,
                       g.full_name, g.greet_as, g.email, g.mobile,
                       (SELECT string_agg(i.user_id, ', ' ORDER BY i.user_id) FROM whatsapp_identities i WHERE i.number = g.mobile) AS whatsapp_id, g.reply, g.replied_at, g.arrived_at,
                       g.other_allergy, g.other_diet, g.other_access, g.needs_note AS private_note, g.created_at AS added_at
                FROM   guests g
                JOIN   events e ON e.id = g.event_id
                WHERE  g.id IN (:ids) AND e.organisation_id = :organisation
                ORDER  BY e.starts_at, g.host_id NULLS FIRST, g.position, g.id
                SQL,
            ['ids' => $recordIds, 'organisation' => $organisation->getId()->toRfc4122()],
            $ids,
        );
        foreach ($guests as $at => $row) {
            foreach (['replied_at', 'arrived_at', 'added_at'] as $time) {
                $guests[$at][$time] = self::utcOf($row[$time]);
            }
        }

        $found = Vec\map($guests, static fn (array $row): string => Type\string()->coerce($row['id']));

        $needs = [] === $found ? [] : $this->connection->fetchAllAssociative(
            'SELECT guest_id, kind, code FROM guest_needs WHERE guest_id IN (:ids) ORDER BY guest_id, kind, code',
            ['ids' => $found],
            $ids,
        );

        $messages = [] === $found ? [] : $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT id, recipient_id AS guest_id, event_id, type, channel, address, status, not_sent_reason, provider_report, provider_reported_at, created_at AS queued_at, finished_at
                FROM   notification_deliveries
                WHERE  recipient_kind = :guest AND recipient_id IN (:ids)
                ORDER  BY created_at, id
                SQL,
            ['guest' => NotificationAudienceKind::Guest->value, 'ids' => $found],
            $ids,
        );

        foreach ($messages as $at => $row) {
            foreach (['provider_reported_at', 'queued_at', 'finished_at'] as $time) {
                $messages[$at][$time] = self::utcOf($row[$time]);
            }
        }

        return ['guests' => $guests, 'needs' => $needs, 'messages' => $messages, 'opt_outs' => $this->optOuts($organisation, $guests), 'whatsapp_consents' => $this->whatsAppConsents($organisation, $found)];
    }

    /**
     * @param list<string> $guestIds matched by the guest recorded, never by number: people share numbers, and a number is reused (sc-206754)
     *
     * @return list<array<string, mixed>>
     */
    private function whatsAppConsents(Organisation $organisation, array $guestIds): array
    {
        if ([] === $guestIds) {
            return [];
        }

        return Vec\map(
            $this->connection->fetchAllAssociative(
                <<<'SQL'
                    SELECT guest_id, recorded_at, source, how, label, line, language
                    FROM   guest_whatsapp_consents
                    WHERE  organisation_id = :organisation AND guest_id IN (:ids)
                    ORDER  BY recorded_at, id
                    SQL,
                ['organisation' => $organisation->getId()->toRfc4122(), 'ids' => $guestIds],
                ['ids' => ArrayParameterType::STRING],
            ),
            static fn (array $row): array => [...$row, 'recorded_at' => self::utcOf($row['recorded_at'])],
        );
    }

    /**
     * @param list<array<string, mixed>> $guests
     *
     * @return list<array<string, mixed>>
     */
    private function optOuts(Organisation $organisation, array $guests): array
    {
        $string = Type\nullable(Type\string());
        /** @var array<string, array<string, string>> $byHash */
        $byHash = [];

        foreach ($guests as $guest) {
            $email = $string->coerce($guest['email']);
            $mobile = $string->coerce($guest['mobile']);

            if (null !== $email) {
                $byHash[GuestChannel::Email->value][$this->guestSuppressions->hashOf($email)] = $email;
            }

            if (null !== $mobile) {
                $byHash[GuestChannel::Texts->value][$this->guestSuppressions->hashOf($mobile)] = $mobile;
                $byHash[GuestChannel::WhatsApp->value][$this->guestSuppressions->hashOf($mobile)] = $mobile;
            }
        }

        $rows = [];

        foreach ($byHash as $channel => $addresses) {
            foreach ($this->connection->fetchAllAssociative(
                'SELECT address_hash, reason, suppressed_at FROM guest_suppressions WHERE organisation_id = :organisation AND channel = :channel AND address_hash IN (:hashes) ORDER BY suppressed_at',
                ['organisation' => $organisation->getId()->toRfc4122(), 'channel' => $channel, 'hashes' => Vec\keys($addresses)],
                ['hashes' => ArrayParameterType::STRING],
            ) as $row) {
                $rows[] = ['channel' => $channel, 'address' => $addresses[Type\string()->coerce($row['address_hash'])] ?? null, 'how' => $row['reason'], 'at' => self::utcOf($row['suppressed_at'])];
            }
        }

        $texts = $byHash[GuestChannel::Texts->value] ?? [];

        if ([] !== $texts) {
            foreach ($this->connection->fetchAllAssociative(
                'SELECT address_hash, stopped_at FROM text_stops WHERE address_hash IN (:hashes) ORDER BY stopped_at',
                ['hashes' => Vec\keys($texts)],
                ['hashes' => ArrayParameterType::STRING],
            ) as $row) {
                $rows[] = ['channel' => GuestChannel::Texts->value, 'address' => $texts[Type\string()->coerce($row['address_hash'])] ?? null, 'how' => 'texted_stop', 'at' => self::utcOf($row['stopped_at'])];
            }
        }

        return Vec\values(Dict\sort_by($rows, static fn (array $row): string => Type\string()->coerce($row['at'] ?? '')));
    }

    private static function cell(mixed $value): string
    {
        return match (true) {
            null === $value => '',
            \is_bool($value) => $value ? 'true' : 'false',
            default => Type\string()->coerce($value),
        };
    }

    private static function utcOf(mixed $stored): ?string
    {
        return null === $stored ? null : self::utc(new DateTimeImmutable(Type\string()->coerce($stored), new DateTimeZone('UTC')));
    }

    private static function utc(DateTimeImmutable $at): string
    {
        return $at->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z');
    }
}
