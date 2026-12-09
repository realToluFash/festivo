<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\AI\Interfaces\ReachedEventLoaderInterface;
use App\Entity\Event;
use App\Enum\Permission;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use Symfony\Component\Uid\Uuid;

/** How a tool loads an id the model sent: behind the asking person's grants and within the conversation's scope, as the routes do, and never by the id alone. Out of reach is 404, never 403 (sc-79). */
final readonly class ToolReach
{
    public function __construct(
        private EventDirectoryInterface $eventDirectory,
        private MembershipDirectoryInterface $membershipDirectory,
        private ReachedEventLoaderInterface $reachedEventLoader,
    ) {
    }

    public function event(ToolScope $scope, Uuid $eventId): Event
    {
        if (null !== $scope->eventId && !$scope->eventId->equals($eventId)) {
            throw self::notFound();
        }

        $organisationId = $this->eventDirectory->organisationOf($eventId);

        if (null === $organisationId || !$organisationId->equals($scope->organisationId)) {
            throw self::notFound();
        }

        $grants = $this->membershipDirectory->grantsOnEvent($scope->user, $organisationId, $eventId);

        if (null === $grants || !$grants->holds(Permission::EventsRead)) {
            throw self::notFound();
        }

        return $this->reachedEventLoader->event($eventId) ?? throw self::notFound();
    }

    private static function notFound(): ApiException
    {
        return ApiException::notFound('access.not_found');
    }
}
