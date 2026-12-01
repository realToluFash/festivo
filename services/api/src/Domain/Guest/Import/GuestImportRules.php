<?php

declare(strict_types=1);

namespace App\Domain\Guest\Import;

use App\Domain\Guest\GuestRules;
use App\Domain\Guest\Model\GroupChoice;
use App\Domain\Guest\Model\ImportedRow;
use App\Entity\Guest;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/**
 * Each import row checked again as GuestRules checks one guest, never trusting the web's checks (sc-3781); held to /guest-import-rows.json with packages/domain.
 *
 * @phpstan-type ImportRowInput array{row: int, fullName: string, email?: ?string, mobile?: ?array{countryCode: string, number: string}, companions?: int, needs?: ?array{allergies?: list<string>, diet?: list<string>, note?: ?string}, group?: ?array{id?: ?string, name?: ?string}, update?: ?string}
 */
final readonly class GuestImportRules
{
    public const int ROWS_MOST = 5_000;

    private const array FIELDS = [
        'fullName' => 'fullName',
        'email' => 'email',
        'mobile' => 'mobile',
        'countryCode' => 'mobile',
        'companions' => 'companions',
        'needs' => 'needs',
        'group' => 'group',
    ];

    public function __construct(
        private GuestRules $guestRules,
    ) {
    }

    /** @return Type\TypeInterface<ImportRowInput> one row as the web sends it */
    public static function rowType(): Type\TypeInterface
    {
        return Type\shape([
            'row' => Type\int(),
            'fullName' => Type\string(),
            'email' => Type\optional(Type\nullable(Type\string())),
            'mobile' => Type\optional(Type\nullable(Type\shape([
                'countryCode' => Type\string(),
                'number' => Type\string(),
            ]))),
            'companions' => Type\optional(Type\int()),
            'needs' => Type\optional(Type\nullable(Type\shape([
                'allergies' => Type\optional(Type\vec(Type\string())),
                'diet' => Type\optional(Type\vec(Type\string())),
                'note' => Type\optional(Type\nullable(Type\string())),
            ]))),
            'group' => Type\optional(Type\nullable(Type\shape([
                'id' => Type\optional(Type\nullable(Type\string())),
                'name' => Type\optional(Type\nullable(Type\string())),
            ]))),
            'update' => Type\optional(Type\nullable(Type\string())),
        ]);
    }

    /**
     * @param list<ImportRowInput> $rows
     *
     * @return non-empty-list<ImportedRow>
     */
    public function rows(array $rows): array
    {
        if ([] === $rows || Iter\count($rows) > self::ROWS_MOST) {
            throw ApiException::validation([$this->guestRules->violation(
                'rows',
                [] === $rows ? 'validation.guest_import_none' : 'validation.guest_import_too_many',
            )]);
        }

        $violations = [];
        $accepted = [];
        $seen = Dict\count_values(Vec\map($rows, static fn (array $row): int => $row['row']));

        foreach ($rows as $row) {
            $at = $row['row'];

            if ($at < 1 || $seen[$at] > 1) {
                $violations[] = [
                    ...$this->guestRules->violation("rows.{$at}", 'validation.guest_import_row_twice'),
                    'propertyPath' => "rows.{$at}.row",
                ];
                continue;
            }

            try {
                $accepted[] = $this->row($row);
            } catch (ApiException $refused) {
                if (ErrorCode::ValidationFailed !== $refused->errorCode) {
                    throw $refused;
                }

                foreach ($refused->violations as $violation) {
                    $violations[] = [
                        ...$violation,
                        'propertyPath' => "rows.{$at}." . self::field($violation['propertyPath']),
                    ];
                }
            }
        }

        if ([] !== $violations || [] === $accepted) {
            throw ApiException::validation($violations);
        }

        return $accepted;
    }

    /** @param ImportRowInput $row */
    private function row(array $row): ImportedRow
    {
        $companions = $row['companions'] ?? 0;
        $outOfRange = $companions < 0 || $companions > Guest::COMPANIONS_MAXIMUM;
        $violations = $outOfRange
            ? [$this->guestRules->violation('companions', 'validation.guest_import_companions')]
            : [];
        $needs = $row['needs'] ?? null;
        $group = $row['group'] ?? null;
        $groupId = $group['id'] ?? null;

        try {
            $new = $this->guestRules->guest(
                $row['fullName'],
                $row['email'] ?? null,
                $row['mobile'] ?? null,
                Vec\fill(Type\uint()->coerce(Math\clamp($companions, 0, Guest::COMPANIONS_MAXIMUM)), null),
                needs: null === $needs
                    ? null
                    : [
                        'allergies' => $needs['allergies'] ?? [],
                        'diet' => $needs['diet'] ?? [],
                        'note' => $needs['note'] ?? null,
                    ],
                group: null === $group
                    ? null
                    : new GroupChoice($groupId, null === $groupId ? $group['name'] ?? null : null),
            );
        } catch (ApiException $refused) {
            throw ErrorCode::ValidationFailed === $refused->errorCode
                ? ApiException::validation([...$violations, ...$refused->violations])
                : $refused;
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $update = $row['update'] ?? null;

        return new ImportedRow($row['row'], $new, null === $update || '' === Str\trim($update) ? null : $update);
    }

    private static function field(string $path): string
    {
        $first = Str\split($path, '.')[0] ?? $path;

        return self::FIELDS[$first] ?? $first;
    }
}
