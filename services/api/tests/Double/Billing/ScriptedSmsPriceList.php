<?php

declare(strict_types=1);

namespace App\Tests\Double\Billing;

use App\Domain\Billing\Meter\Exception\PriceListUnreadable;
use App\Domain\Billing\Meter\Interfaces\SmsPriceListInterface;
use Psl\Iter;

/** Answers as infra/smocker/mocks.yml does: Australia and Japan priced, Cuba with none, and nothing readable for any other country. */
final class ScriptedSmsPriceList implements SmsPriceListInterface
{
    /** @var array<string, ?positive-int> micro-dollars per segment */
    public array $prices = ['AU' => 60_000, 'JP' => 75_000, 'CU' => null];

    /** @var list<string> */
    public array $reads = [];

    public bool $down = false;

    public function microDollarsPerSegment(string $country): ?int
    {
        $this->reads[] = $country;

        if ($this->down || !Iter\contains_key($this->prices, $country)) {
            throw new PriceListUnreadable('It answered 500.');
        }

        return $this->prices[$country];
    }
}
