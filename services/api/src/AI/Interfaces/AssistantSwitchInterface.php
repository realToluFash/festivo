<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use Symfony\Component\Uid\Uuid;

/** Whether an organisation's data may go to a model: its country served (sc-159250) and its own choice (sc-3991), both checked before anything of it is sent. */
interface AssistantSwitchInterface
{
    /** Read fresh, so a switch saved a moment ago holds for the next turn. An organisation that no longer exists reads as on: its route refuses it first. */
    public function isOn(Uuid $organisationId): bool;

    /** The organisation's country when the model's provider does not serve it (sc-159250), checked ahead of the switch; null when it is served, or the organisation no longer exists. */
    public function notOfferedIn(Uuid $organisationId): ?string;
}
