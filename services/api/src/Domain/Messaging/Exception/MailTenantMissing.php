<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Exception;

use RuntimeException;

/** A guest's email whose organisation has no usable tenant. It is retried as any failed send is, since the tenant may be made in the meantime. */
final class MailTenantMissing extends RuntimeException
{
}
