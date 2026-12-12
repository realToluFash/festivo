<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Seating\Numbers\SeatingNumbers;
use App\Enum\Permission;
use Symfony\Component\Uid\Uuid;

final readonly class SeatingLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private SeatingNumbers $seatingNumbers,
    ) {
    }

    /**
     * The room in numbers as its route answers it (sc-103), with its reason when there is no plan (sc-3992).
     *
     * @return array<string, mixed>
     */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/seating-numbers', permission: Permission::SeatingRead, lookedAt: 'assistant.looked_at.seating_numbers')]
    public function readSeatingNumbers(ToolScope $scope, Uuid $eventId): array
    {
        return $this->seatingNumbers->of($this->toolReach->event($scope, $eventId));
    }
}
