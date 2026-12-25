<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Domain\User\Phone\PhoneCountries;
use Psl\Iter;
use Symfony\Component\DependencyInjection\Attribute\Autowire;

final readonly class EventSmsDestinations
{
    /** @var list<string> */
    private array $closed;

    public function __construct(#[Autowire(env: 'EVENT_SMS_CLOSED_COUNTRIES')] string $closed)
    {
        $this->closed = PhoneCountries::codes($closed);
    }

    public function closed(string $country): bool
    {
        return Iter\contains($this->closed, $country);
    }

    public static function country(?string $number): ?string
    {
        return PhoneCountries::of($number);
    }
}
