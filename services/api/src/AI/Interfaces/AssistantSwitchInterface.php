<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use Symfony\Component\Uid\Uuid;

/** An organisation's own choice whether its data goes to a model (sc-3991), checked before anything of it is sent. */
interface AssistantSwitchInterface
{
    /** Read fresh, so a switch saved a moment ago holds for the next turn. An organisation that no longer exists reads as on: its route refuses it first. */
    public function isOn(Uuid $organisationId): bool;
}
