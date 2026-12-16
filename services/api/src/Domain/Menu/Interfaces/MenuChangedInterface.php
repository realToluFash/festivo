<?php

declare(strict_types=1);

namespace App\Domain\Menu\Interfaces;

use App\Entity\Event;
use Symfony\Component\DependencyInjection\Attribute\AutoconfigureTag;

/** Told each time the menu is published: a pick or a dish's cost moves a From the menu budget line (sc-163895). */
#[AutoconfigureTag(self::TAG)]
interface MenuChangedInterface
{
    public const string TAG = 'app.menu_changed';

    public function menuChanged(Event $event): void;
}
