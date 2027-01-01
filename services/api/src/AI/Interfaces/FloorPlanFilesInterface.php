<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Model\Attachment;
use App\AI\Tool\ToolScope;
use App\Http\Exception\ApiException;
use Symfony\Component\Uid\Uuid;

/** The floor plans people uploaded for the assistant (sc-3996): read once for the turn that proposes the room, and erased with the conversation's text. */
interface FloorPlanFilesInterface
{
    /** The one tool a floor plan is read for. */
    public const string TOOL = 'propose_room';

    /** @throws ApiException when this person uploaded no such file for this event, or it is one the panel would have refused */
    public function read(ToolScope $scope, Uuid $uploadId): Attachment;

    /** @return int how many files were erased */
    public function eraseDue(): int;

    public function eraseForEvent(Uuid $eventId): int;

    public function eraseForOrganisation(Uuid $organisationId): int;

    public function eraseForAccount(Uuid $userId): int;
}
