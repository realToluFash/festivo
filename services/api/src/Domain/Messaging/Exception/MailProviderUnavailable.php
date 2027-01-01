<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Exception;

use RuntimeException;

final class MailProviderUnavailable extends RuntimeException
{
}
