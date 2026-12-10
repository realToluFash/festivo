<?php

declare(strict_types=1);

namespace App\Tests\Double;

use App\Address\Interfaces\AddressProviderInterface;
use App\Address\Model\Address;
use App\Address\Model\Suggestion;
use Throwable;

final class CountingAddressProvider implements AddressProviderInterface
{
    public int $suggestCalls = 0;

    public int $resolveCalls = 0;

    /** @var list<string> the session each call carried, in order */
    public array $sessions = [];

    /** @param list<Suggestion>|null $suggestions */
    public function __construct(
        private readonly ?Throwable $suggestThrows = null,
        private readonly ?Throwable $resolveThrows = null,
        private readonly ?array $suggestions = null,
    ) {
    }

    public function suggest(string $query, ?string $countryCode, string $session): array
    {
        ++$this->suggestCalls;
        $this->sessions[] = $session;

        if (null !== $this->suggestThrows) {
            throw $this->suggestThrows;
        }

        return $this->suggestions ?? [new Suggestion('node:1', $query)];
    }

    public function resolve(string $id, string $session): Address
    {
        ++$this->resolveCalls;
        $this->sessions[] = $session;

        if (null !== $this->resolveThrows) {
            throw $this->resolveThrows;
        }

        return new Address('somewhere', city: 'Lagos', placeId: $id);
    }
}
