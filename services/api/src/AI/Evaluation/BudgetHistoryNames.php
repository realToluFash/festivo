<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\Enum\CostBasis;
use App\Enum\CostCategory;
use App\Locale\NameNormaliser;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Throwable;

/** Whether the `propose_budget_lines` calls name every line of the fixture's budget history that its budget does not hold as the history names it, matched as `PastRates` matches a line to its past rate (sc-108). A line named otherwise gets no history and reads "A guess". */
final class BudgetHistoryNames
{
    /** @param list<array{name: string, args: array<string, mixed>, proposes: bool}> $calls */
    public static function kept(array $calls, Fixture $fixture): bool
    {
        $held = self::keys(self::lines($fixture, '/budget', 'costs'));
        $proposed = self::keys(Vec\flat_map(
            Vec\filter($calls, static fn (array $call): bool => 'propose_budget_lines' === $call['name']),
            static fn (array $call): array => self::sent($call['args']['lines'] ?? null),
        ));

        return Iter\all(
            self::keys(self::lines($fixture, '/budget/history', 'lines')),
            static fn (string $key): bool => Iter\contains($held, $key) || Iter\contains($proposed, $key),
        );
    }

    /** @return list<mixed> */
    private static function lines(Fixture $fixture, string $suffix, string $field): array
    {
        foreach ($fixture->resources as $uri => $data) {
            if (Str\ends_with($uri, $suffix) && \is_array($data) && \is_array($data[$field] ?? null)) {
                return Vec\values($data[$field]);
            }
        }

        return [];
    }

    /** @return list<mixed> */
    private static function sent(mixed $lines): array
    {
        try {
            $sent = \is_string($lines) ? Json\decode($lines) : $lines;
        } catch (Throwable) {
            return [];
        }

        return \is_array($sent) ? Vec\values($sent) : [];
    }

    /**
     * @param list<mixed> $lines
     *
     * @return list<string>
     */
    private static function keys(array $lines): array
    {
        $line = Type\shape(['name' => Type\string(), 'category' => Type\string(), 'basis' => Type\string()], true);
        $keys = [];

        foreach ($lines as $one) {
            if (!$line->matches($one)) {
                continue;
            }

            $category = CostCategory::tryFrom($one['category']);
            $basis = CostBasis::tryFrom($one['basis']);
            $name = NameNormaliser::name($one['name']);

            if (null !== $category && null !== $basis && '' !== $name) {
                $keys[] = $category->value . "\u{1F}" . $basis->value . "\u{1F}" . NameNormaliser::key($name);
            }
        }

        return $keys;
    }
}
