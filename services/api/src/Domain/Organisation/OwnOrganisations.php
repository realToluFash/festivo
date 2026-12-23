<?php

declare(strict_types=1);

namespace App\Domain\Organisation;

use Psl\Str;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** The staff and test organisations Soirely made itself, left out of the figures it watches (sc-150600, sc-158866). */
final readonly class OwnOrganisations
{
    /** @var list<string> */
    private array $ids;

    /** @param ?string $ids SOIRELY_OWN_ORGANISATIONS: organisation ids, comma-separated */
    public function __construct(?string $ids)
    {
        $this->ids = Vec\map(
            Vec\filter(Vec\map(Str\split($ids ?? '', ','), Str\trim(...)), static fn (string $id): bool => '' !== $id),
            static fn (string $id): string => Uuid::fromString($id)->toRfc4122(),
        );
    }

    /** The ids as a Postgres array literal, for `= ANY (CAST(:own AS uuid[]))`. */
    public function asSqlArray(): string
    {
        return '{' . Str\join($this->ids, ',') . '}';
    }
}
