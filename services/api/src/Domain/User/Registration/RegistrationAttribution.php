<?php

declare(strict_types=1);

namespace App\Domain\User\Registration;

use App\Enum\IdentityProvider;
use App\Enum\RegistrationSource;
use Psl\Regex;
use Psr\Cache\CacheItemPoolInterface;

final readonly class RegistrationAttribution
{
    public function __construct(
        private CacheItemPoolInterface $providerSources,
        private string $appEnv,
        private bool $noticePublished,
    ) {
    }

    public function source(mixed $value): ?RegistrationSource
    {
        return 'prod' !== $this->appEnv || $this->noticePublished ? RegistrationSource::fromInput($value) : null;
    }

    public function holdForProvider(IdentityProvider $provider, mixed $state, mixed $value): void
    {
        $source = $this->source($value);
        $key = self::providerKey($provider, $state);

        if (null !== $source && null !== $key) {
            $this->providerSources->save($this->providerSources->getItem($key)->set($source->value));
        }
    }

    public function takeForProvider(IdentityProvider $provider, mixed $state): ?RegistrationSource
    {
        $key = self::providerKey($provider, $state);

        if (null === $key) {
            return null;
        }

        $item = $this->providerSources->getItem($key);

        if (!$item->isHit()) {
            return null;
        }

        $this->providerSources->deleteItem($key);

        return $this->source($item->get());
    }

    private static function providerKey(IdentityProvider $provider, mixed $state): ?string
    {
        return \is_string($state) && Regex\matches($state, '/\A[A-Za-z0-9_-]{43}\z/')
            ? $provider->value . '.' . $state
            : null;
    }
}
