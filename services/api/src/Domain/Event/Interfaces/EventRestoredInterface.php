<?php

declare(strict_types=1);

namespace App\Domain\Event\Interfaces;

use App\Entity\Event;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Told inside support's restore transaction, once the event is back: the enquiry it was made from (sc-161250). */
#[AutoconfigureTag(self::TAG)]
interface EventRestoredInterface
{
    public const string TAG = 'app.event_restored';

    /** @return ?string a line for support's console, in English only */
    public function restored(Event $event, string $agent): ?string;
}
