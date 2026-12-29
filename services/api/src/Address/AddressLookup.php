<?php

declare(strict_types=1);

namespace App\Address;

use App\Address\Exception\AddressNotFound;
use App\Address\Exception\ProviderUnavailable;
use App\Address\Interfaces\AddressProviderInterface;
use App\Address\Model\Address;
use App\Address\Model\Suggestion;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\Uid\Uuid;

/** Nothing the provider answers is shared or kept: a pick is held for its planner's save alone, or a day (sc-141233). */
final readonly class AddressLookup
{
    public const int MIN_QUERY_LENGTH = 3;

    public function __construct(
        private AddressProviderInterface $addressProvider,
        private CacheItemPoolInterface $cache,
        private int $sessionIdleSeconds = 180,
        private int $holdSeconds = 86400,
    ) {
    }

    /** @return list<Suggestion> */
    public function suggest(string $planner, string $query, ?string $countryCode = null): array
    {
        $trimmed = Str\trim($query);

        if (Str\length($trimmed) < self::MIN_QUERY_LENGTH) {
            return [];
        }

        return $this->distinct($this->addressProvider->suggest($trimmed, $countryCode, $this->session($planner)));
    }

    /** @throws AddressNotFound|ProviderUnavailable */
    public function resolve(string $planner, string $id): Address
    {
        $address = $this->addressProvider->resolve($id, $this->session($planner));
        $this->cache->deleteItem($this->key('session', $planner));

        $held = $this->cache->getItem($this->key('held', $planner, $id));
        $held->set($address);
        $held->expiresAfter($this->holdSeconds);
        $this->cache->save($held);

        return $address;
    }

    /** The pick this planner made, without asking the provider: a save never waits on it. */
    public function held(string $planner, string $id): ?Address
    {
        $item = $this->cache->getItem($this->key('held', $planner, $id));

        return $item->isHit() ? Type\instance_of(Address::class)->coerce($item->get()) : null;
    }

    public function release(string $planner, string $id): void
    {
        $this->cache->deleteItem($this->key('held', $planner, $id));
    }

    private function session(string $planner): string
    {
        $item = $this->cache->getItem($this->key('session', $planner));
        $token = $item->isHit() ? Type\string()->coerce($item->get()) : Uuid::v4()->toRfc4122();

        $item->set($token);
        $item->expiresAfter($this->sessionIdleSeconds);
        $this->cache->save($item);

        return $token;
    }

    /**
     * Two rows that read the same are one choice offered twice, so the one the provider ranked higher stays.
     *
     * @param list<Suggestion> $suggestions
     *
     * @return list<Suggestion>
     */
    private function distinct(array $suggestions): array
    {
        return Vec\unique_by(
            $suggestions,
            static fn (Suggestion $suggestion): array => [
                Str\lowercase(Str\trim($suggestion->text)),
                null === $suggestion->secondaryText ? null : Str\lowercase(Str\trim($suggestion->secondaryText)),
            ],
        );
    }

    private function key(string $kind, string ...$parts): string
    {
        return Str\format('address.%s.%s', $kind, \hash('xxh128', Str\join(Vec\values($parts), '|')));
    }
}
