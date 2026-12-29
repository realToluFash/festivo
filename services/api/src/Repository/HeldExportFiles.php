<?php

declare(strict_types=1);

namespace App\Repository;

use App\Enum\OrganisationExportStatus;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;

/** The prepared files of one kind that someone may still download, or that a try may still be writing. */
final readonly class HeldExportFiles
{
    /**
     * @param list<string>       $downloadable keys
     * @param array<string, int> $preparing    each export's latest try, by its id
     */
    public function __construct(
        private array $downloadable,
        private array $preparing,
    ) {
    }

    /** @param list<array<string, mixed>> $rows */
    public static function fromRows(array $rows): self
    {
        $downloadable = [];
        $preparing = [];

        foreach (Type\vec(Type\shape(['id' => Type\string(), 'status' => Type\string(), 'attempts' => Type\int(), 'file_key' => Type\nullable(Type\string())]))->coerce($rows) as $row) {
            if (OrganisationExportStatus::Preparing->value === $row['status']) {
                $preparing[$row['id']] = $row['attempts'];
            } elseif (null !== $row['file_key']) {
                $downloadable[] = $row['file_key'];
            }
        }

        return new self($downloadable, $preparing);
    }

    /** A try before the latest can no longer finish, so its file is nobody's; one numbered after it is left until the export settles, in case a restored row's next try is writing that key. */
    public function holds(string $key): bool
    {
        if (Iter\contains($this->downloadable, $key)) {
            return true;
        }

        $parts = Regex\first_match($key, '#/([0-9a-f-]{36})-(\d+)\.[a-z]+$#');
        $latest = $this->preparing[$parts[1] ?? ''] ?? null;

        return null !== $latest && (Str\to_int($parts[2] ?? '') ?? 0) >= $latest;
    }
}
