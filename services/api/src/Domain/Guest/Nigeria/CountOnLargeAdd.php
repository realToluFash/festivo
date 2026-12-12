<?php

declare(strict_types=1);

namespace App\Domain\Guest\Nigeria;

use App\Http\AfterResponse;
use Psl\Str;

/** sc-150600's count between Mondays, once one request has added enough Nigerian numbers that the owner cannot wait for the next one (sc-158862). Guests added one at a time are left to the Monday run. */
final readonly class CountOnLargeAdd
{
    public const int RUNS_AT = 50;

    public function __construct(
        private PeopleInNigeria $peopleInNigeria,
        private AfterResponse $afterResponse,
    ) {
    }

    public static function isNigerian(?string $mobile): bool
    {
        return null !== $mobile && Str\starts_with($mobile, '+234');
    }

    /** @param int $nigerianMobiles the guests the request added with a `+234` number, told once what added them is committed */
    public function added(int $nigerianMobiles): void
    {
        if ($nigerianMobiles < self::RUNS_AT) {
            return;
        }

        $this->afterResponse->defer(function (): void {
            $this->peopleInNigeria->count();
        });
    }
}
