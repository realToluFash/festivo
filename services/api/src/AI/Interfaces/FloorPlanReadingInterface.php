<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Evaluation\RoomRead;
use App\AI\Model\Attachment;

/** A floor plan's way through the product without an event, for the evaluation run (sc-3996): the file as it goes to the model, and the model's reading as the server lays it in an empty room. */
interface FloorPlanReadingInterface
{
    public function attachment(string $bytes): Attachment;

    /** @param array<string, mixed> $args propose_room's */
    public function laid(array $args, int $widthCm, int $lengthCm): RoomRead;
}
