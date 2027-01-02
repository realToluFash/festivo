<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use UnitEnum;

/** What one print's feature names found, by what they were placed among, so a plan tried at another drop or band reuses every name the change does not reach. Points match to a millionth, as the same plan moved down and back lands a rounding error away. */
final class ChipMemo
{
    /** @var array<string, mixed> */
    private array $found = [];

    public static function key(mixed ...$parts): string
    {
        return \md5(\serialize(self::plain($parts)));
    }

    /**
     * @template T
     *
     * @param Closure(): T $find
     *
     * @return T
     */
    public function of(string $key, Closure $find): mixed
    {
        if (!Iter\contains_key($this->found, $key)) {
            $this->found[$key] = $find();
        }

        /** @var T */
        return $this->found[$key];
    }

    private static function plain(mixed $value): mixed
    {
        return match (true) {
            \is_float($value) => Math\round($value, 6) + 0.0,
            $value instanceof UnitEnum => $value->name,
            \is_object($value) => Dict\map(\get_object_vars($value), self::plain(...)),
            \is_array($value) => Dict\map($value, self::plain(...)),
            default => $value,
        };
    }
}
