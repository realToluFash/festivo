<?php

declare(strict_types=1);

namespace App\Tests\Traits;

use Doctrine\DBAL\Connection;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Uid\Uuid;

/**
 * One row of any table, for a test about what a query leaves behind rather than how the row came to be.
 *
 * @phpstan-require-extends \Symfony\Bundle\FrameworkBundle\Test\KernelTestCase
 */
trait SeedsRows
{
    /** @var array<string, string> the row a required foreign key points to, by table */
    private array $parents = [];

    abstract private function db(): Connection;

    /**
     * Every column that must have a value and is not given one is filled by its type.
     *
     * @param array<string, scalar|null> $values
     */
    private function row(string $table, array $values = []): string
    {
        foreach ($this->required($table) as ['name' => $name, 'type' => $type, 'length' => $length, 'parent' => $parent]) {
            if (!isset($values[$name])) {
                $values[$name] = null === $parent ? self::filler($type, $length) : ($this->parents[$parent] ??= $this->row($parent));
            }
        }

        $columns = Vec\keys($values);
        $this->db()->executeStatement(
            Str\format('INSERT INTO %s (%s) VALUES (%s)', $table, Str\join($columns, ', '), Str\join(Vec\map($columns, static fn (string $column): string => ':' . $column), ', ')),
            $values,
        );

        return Type\string()->coerce($values['id'] ?? '');
    }

    /** @return list<array{name: string, type: string, length: ?int<0, max>, parent: ?string}> */
    private function required(string $table): array
    {
        return Type\vec(Type\shape(['name' => Type\string(), 'type' => Type\string(), 'length' => Type\nullable(Type\uint()), 'parent' => Type\nullable(Type\string())]))->coerce($this->db()->fetchAllAssociative(
            <<<'SQL'
                SELECT c.column_name AS name, c.data_type AS type, c.character_maximum_length AS length,
                       (SELECT k.confrelid::regclass::text
                          FROM pg_constraint k
                          JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
                         WHERE k.contype = 'f' AND k.conrelid = c.table_name::regclass AND a.attname = c.column_name
                         LIMIT 1) AS parent
                FROM   information_schema.columns c
                WHERE  c.table_schema = current_schema() AND c.table_name = :table
                  AND  c.is_nullable = 'NO' AND (c.column_default IS NULL OR c.column_default LIKE 'NULL::%')
                SQL,
            ['table' => $table],
        ));
    }

    /** @param ?int<0, max> $length */
    private static function filler(string $type, ?int $length): int|string
    {
        return match ($type) {
            'uuid' => Uuid::v7()->toRfc4122(),
            'json', 'jsonb' => '[]',
            'boolean' => 'false',
            'smallint', 'integer', 'bigint', 'numeric' => 1,
            'date' => new Clock()->now()->format('Y-m-d'),
            'timestamp without time zone' => new Clock()->now()->format('Y-m-d H:i:s'),
            default => Str\slice(SecureRandom\string(32, 'abcdefghijklmnopqrstuvwxyz'), 0, $length ?? 32),
        };
    }
}
