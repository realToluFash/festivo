<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use App\Domain\Messaging\Exception\MailProviderUnavailable;

/** Makes the tenants the mail provider keeps organisations' guest email apart by. */
interface MailTenantProvidingInterface
{
    /** False where mail goes to no provider, as in local development. */
    public function hasTenants(): bool;

    /**
     * Makes the tenant ready to send guests' email. Safe to run again on one already made, or half made.
     *
     * @throws MailProviderUnavailable
     */
    public function provide(string $tenant): void;
}
