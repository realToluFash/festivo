<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Exception\MailProviderUnavailable;

/** Where the mail provider leaves the mail it received. */
interface InboundMailStoreInterface
{
    /**
     * @return resource the whole message (RFC 5322)
     *
     * @throws MailProviderUnavailable
     */
    public function read(string $key);
}
