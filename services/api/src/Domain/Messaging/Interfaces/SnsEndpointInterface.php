<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Exception\MailProviderUnavailable;

/** What SnsGate fetches from Amazon SNS. It checks each address is SNS's own first. */
interface SnsEndpointInterface
{
    /**
     * @return string the PEM certificate SNS signed with
     *
     * @throws MailProviderUnavailable
     */
    public function certificate(string $url): string;

    /** @throws MailProviderUnavailable */
    public function confirm(string $url): void;
}
