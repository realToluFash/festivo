<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Domain\Guest\TheirData\Model\CoveredRecord;
use App\Domain\Guest\TheirData\Model\RequestStart;
use App\Entity\Organisation;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The records a guest's request covers (sc-30193): one step by email address or mobile, never by name, with companions and deleted events still restorable. */
final readonly class CoveredRecords
{
    private const string MOBILE = '/^\+[1-9]\d{6,14}$/';

    private const string RECORD = <<<'SQL'
        SELECT g.id, g.full_name, g.email, g.mobile, g.host_id, h.full_name AS host_name, g.erased_at,
               e.id AS event_id, e.name AS event_name, e.starts_at, e.deleted_at
        FROM   guests g
        JOIN   events e ON e.id = g.event_id
        LEFT JOIN guests h ON h.id = g.host_id
        WHERE  e.organisation_id = :organisation
        SQL;

    public function __construct(
        private Connection $connection,
    ) {
    }

    public static function contact(?string $typed): RequestStart
    {
        $text = Str\trim($typed ?? '');

        if ('' === $text) {
            throw new ApiException(ErrorCode::ContactRequired, 'their_data.contact_required');
        }

        if (false !== \filter_var($text, \FILTER_VALIDATE_EMAIL)) {
            return RequestStart::email(Str\lowercase($text));
        }

        $number = Regex\replace($text, '/[\s().-]/', '');

        if (Regex\matches($number, self::MOBILE)) {
            return RequestStart::mobile($number);
        }

        throw new ApiException(ErrorCode::ContactInvalid, 'their_data.contact_invalid');
    }

    public function startGuest(Organisation $organisation, string $guestId): CoveredRecord
    {
        $row = Uuid::isValid($guestId) ? $this->connection->fetchAssociative(self::RECORD . ' AND g.id = :id', ['organisation' => $organisation->getId()->toRfc4122(), 'id' => $guestId]) : false;

        if (false === $row) {
            throw ApiException::notFound('access.not_found');
        }

        return self::record($row, null);
    }

    /** @return list<CoveredRecord> the start first, then each match, each host with its companions under it; with `erased`, the erased records too, as an erasure still running covers them */
    public function of(Organisation $organisation, RequestStart $start, bool $erased = false): array
    {
        $parameters = ['organisation' => $organisation->getId()->toRfc4122()];
        $first = null;
        $email = $start->email;
        $mobile = $start->mobile;

        if (null !== $start->guestId) {
            $first = $this->startGuest($organisation, $start->guestId);

            if ($first->erased && !$erased) {
                return [];
            }

            if (null !== $first->hostId) {
                return [$first];
            }

            $email = null === $first->email ? null : Str\lowercase($first->email);
            $mobile = $first->mobile;
        }

        $hosts = null === $first ? [] : [$first];
        $matches = [];

        if (null !== $email) {
            $matches = [...$matches, ...$this->matching('LOWER(g.email) = :contact', $email, 'email', $parameters, $erased)];
        }

        if (null !== $mobile) {
            $matches = [...$matches, ...$this->matching('g.mobile = :contact', $mobile, 'mobile', $parameters, $erased)];
        }

        foreach ($matches as $match) {
            if (!Iter\any($hosts, static fn (CoveredRecord $host): bool => $host->id === $match->id)) {
                $hosts[] = $match;
            }
        }

        if ([] === $hosts) {
            return [];
        }

        $companions = Dict\group_by(
            Vec\map(
                $this->connection->fetchAllAssociative(
                    self::RECORD . ' AND g.host_id IN (:hosts)' . self::unlessErased($erased) . ' ORDER BY g.position, g.id',
                    [...$parameters, 'hosts' => Vec\map($hosts, static fn (CoveredRecord $host): string => $host->id)],
                    ['hosts' => ArrayParameterType::STRING],
                ),
                static fn (array $row): CoveredRecord => self::record($row, null),
            ),
            static fn (CoveredRecord $companion): string => $companion->hostId ?? '',
        );

        return Vec\flat_map($hosts, static fn (CoveredRecord $host): array => [$host, ...($companions[$host->id] ?? [])]);
    }

    /** @return list<string> */
    public static function ids(array $records): array
    {
        return Vec\map($records, static fn (CoveredRecord $record): string => $record->id);
    }

    /** @return list<string> the events the records are on, each once */
    public static function events(array $records): array
    {
        return Vec\unique(Vec\map($records, static fn (CoveredRecord $record): string => $record->eventId));
    }

    /** @param list<string> $shown */
    public static function same(array $records, array $shown): bool
    {
        $now = Vec\sort(self::ids($records));
        $then = Vec\sort(Vec\unique($shown));

        return $now === $then;
    }

    /**
     * @param 'email'|'mobile'     $match
     * @param array<string, mixed> $parameters
     *
     * @return list<CoveredRecord>
     */
    private function matching(string $where, string $contact, string $match, array $parameters, bool $erased): array
    {
        $rows = $this->connection->fetchAllAssociative(
            self::RECORD . ' AND g.host_id IS NULL' . self::unlessErased($erased) . ' AND ' . $where . ' ORDER BY e.starts_at, g.id',
            [...$parameters, 'contact' => $contact],
        );

        return Vec\map($rows, static fn (array $row): CoveredRecord => self::record($row, $match));
    }

    private static function unlessErased(bool $erased): string
    {
        return $erased ? '' : ' AND g.erased_at IS NULL';
    }

    /**
     * @param array<string, mixed>  $row
     * @param 'email'|'mobile'|null $match
     */
    private static function record(array $row, ?string $match): CoveredRecord
    {
        $string = Type\nullable(Type\string());
        $startsAt = $string->coerce($row['starts_at']);

        return new CoveredRecord(
            Type\string()->coerce($row['id']),
            $string->coerce($row['full_name']),
            $string->coerce($row['email']),
            $string->coerce($row['mobile']),
            Type\string()->coerce($row['event_id']),
            Type\string()->coerce($row['event_name']),
            null === $startsAt ? null : Str\slice($startsAt, 0, 10),
            null !== $row['deleted_at'],
            $match,
            $string->coerce($row['host_id']),
            $string->coerce($row['host_name']),
            null !== $row['erased_at'],
        );
    }
}
