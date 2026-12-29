<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use DateTimeImmutable;

/** Where the mail provider leaves the mail it received. */
interface InboundMailStoreInterface
{
    /**
     * @return ?resource the whole message (RFC 5322), or null once it is gone
     *
     * @throws MailProviderUnavailable
     */
    public function read(string $key);

    /** @throws MailProviderUnavailable */
    public function delete(string $key): void;

    /**
     * Deletes every copy received before the moment given, older versions included.
     *
     * @return int how many
     *
     * @throws MailProviderUnavailable once every copy has been tried, when any is left
     */
    public function deleteReceivedBefore(DateTimeImmutable $moment): int;
}
