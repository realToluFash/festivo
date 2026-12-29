<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Interfaces;

use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

#[AutoconfigureTag(self::BELL_CONTEXT_TAG)]
interface ReplacesBellContextInterface extends NotificationTypeInterface
{
    public const string BELL_CONTEXT_TAG = 'app.notification_replaces_bell_context';
}
