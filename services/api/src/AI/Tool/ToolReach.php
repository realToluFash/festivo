<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\AI\Interfaces\ReachedEventLoaderInterface;
use App\Entity\Event;
use App\Enum\Permission;
use App\Http\Access\Grants;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use LogicException;
use Symfony\Component\Uid\Uuid;

/** How a tool loads an id the model sent: behind the asking person's grants on that event for the permission the tool names, within the conversation's scope, as the routes do, and never by the id alone. Out of reach is 404, never 403 (sc-79). */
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
        $permission = $scope->permission ?? throw new LogicException('ToolReach is reached only from a running tool, whose scope names its permission.');

        if (null !== $scope->eventId && !$scope->eventId->equals($eventId)) {
            throw self::notFound();
        }

        $organisationId = $this->eventDirectory->organisationOf($eventId);

        if (null === $organisationId || !$organisationId->equals($scope->organisationId)) {
            throw self::notFound();
        }

        $grants = $this->membershipDirectory->grantsOnEvent($scope->user, $organisationId, $eventId);

        if (null === $grants || !$grants->holds($permission)) {
            throw self::notFound();
        }

        return $this->reachedEventLoader->event($eventId) ?? throw self::notFound();
    }

    /** Whether the person also holds this on an event already reached, for a key a tool or resource sends only to those who may read it on its route (sc-3984). */
    public function holds(ToolScope $scope, Event $event, Permission $permission): bool
    {
        return $this->membershipDirectory->grantsOnEvent($scope->user, $event->getOrganisation()->getId(), $event->getId())?->holds($permission) ?? false;
    }

    /** The person's grants on an event already reached, for a resource that reads what its route shows each role (sc-3992). */
    public function grants(ToolScope $scope, Event $event): Grants
    {
        return $this->membershipDirectory->grantsOnEvent($scope->user, $event->getOrganisation()->getId(), $event->getId()) ?? throw self::notFound();
    }

    /** Whether the person holds this on the conversation's event, which no resource has loaded: what a turn says it was not given (sc-3992). */
    public function holdsOnScopeEvent(ToolScope $scope, Permission $permission): bool
    {
        return null !== $scope->eventId
            && ($this->membershipDirectory->grantsOnEvent($scope->user, $scope->organisationId, $scope->eventId)?->holds($permission) ?? false);
    }

    private static function notFound(): ApiException
    {
        return ApiException::notFound('access.not_found');
    }
}
