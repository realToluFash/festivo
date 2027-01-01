<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\Model\ServingTable;
use App\Domain\Service\TrayRead;
use App\Domain\Staff\RosterNames;
use App\Entity\GuestRequest;
use App\Enum\RequestKind;
use App\Enum\RequestOutcome;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Vec;

/**
 * What guests asked for and what became of it (sc-4029).
 *
 * @phpstan-type RequestRow array{kind: string, done: int, declined: int, open: int}
 * @phpstan-type Place array{kind: 'table'|'row'|'block', name: ?string, seats: list<string>}
 * @phpstan-type DeclinedRow array{reason: string, kind: string, table: ?Place, at: string, by: ?string}
 */
final readonly class RequestsRaised
{
    private const array KINDS = [RequestKind::Table, RequestKind::Moment, RequestKind::Other, RequestKind::Plate];

    public function __construct(private RosterNames $rosterNames)
    {
    }

    /** @return list<RequestRow> every kind, or none when nothing was raised */
    public function counts(Night $night): array
    {
        return [] === $night->requests ? [] : Vec\map(self::KINDS, static function (RequestKind $kind) use ($night): array {
            $outcomes = Vec\map(Vec\filter($night->requests, static fn (GuestRequest $one): bool => $kind === $one->getKind()), static fn (GuestRequest $one): ?RequestOutcome => $one->getOutcome());
            $count = static fn (?RequestOutcome $outcome): int => Iter\count(Vec\filter($outcomes, static fn (?RequestOutcome $one): bool => $one === $outcome));

            return ['kind' => $kind->value, 'done' => $count(RequestOutcome::Done), 'declined' => $count(RequestOutcome::Declined), 'open' => $count(null)];
        });
    }

    /** @return list<DeclinedRow> in the order declined */
    public function declined(Night $night): array
    {
        $nameOf = $this->rosterNames->of($night->event);
        $declined = Vec\filter($night->requests, static fn (GuestRequest $one): bool => RequestOutcome::Declined === $one->getOutcome());

        return Vec\map(
            Vec\sort_by($declined, static fn (GuestRequest $one): ?DateTimeImmutable => $one->getClosedAt()),
            static function (GuestRequest $one) use ($nameOf, $night): array {
                $table = Iter\search($night->tables, static fn (ServingTable $table): bool => $table->key === $one->getTableKey());

                return [
                    'reason' => $one->getReason() ?? '',
                    'kind' => $one->getKind()->value,
                    'table' => null === $table ? null : ['kind' => $table->kind, 'name' => $table->name, 'seats' => $table->seats],
                    'at' => $night->time($one->getClosedAt() ?? $night->ended),
                    'by' => TrayRead::person($one->getClosedBy(), $night->event, $nameOf)['name'] ?? null,
                ];
            },
        );
    }
}
