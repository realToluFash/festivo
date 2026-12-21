<?php

declare(strict_types=1);

namespace App\Domain\Messaging\EventChanges;

final class VenueChange
{
    public const string ADDRESS_REMOVED = 'eventChanges.line.venueAddressRemoved';
    public const string ADDRESS_ADDED = 'eventChanges.line.venueAddressAdded';
    public const string ADDED = 'eventChanges.line.venueAdded';
    public const string REMOVED = 'eventChanges.line.venueRemoved';
    public const string CHANGED = 'eventChanges.line.venue';

    /**
     * @param ?array{name: ?string, address: ?string} $was
     * @param ?array{name: ?string, address: ?string} $is
     *
     * @return array{0: ?string, 1: ?string, 2: string}
     */
    public static function sides(?array $was, ?array $is): array
    {
        if (null !== $was && null !== $is && null !== $was['name'] && $was['name'] === $is['name']) {
            return match (true) {
                null === $is['address'] && null !== $was['address'] => [$was['address'], null, self::ADDRESS_REMOVED],
                null === $was['address'] && null !== $is['address'] => [null, $is['address'], self::ADDRESS_ADDED],
                default => [$was['address'], $is['address'], self::CHANGED],
            };
        }

        $was = null === $was ? null : $was['name'] ?? $was['address'];
        $is = null === $is ? null : $is['name'] ?? $is['address'];

        return [$was, $is, match (true) {
            null === $was => self::ADDED,
            null === $is => self::REMOVED,
            default => self::CHANGED,
        }];
    }
}
