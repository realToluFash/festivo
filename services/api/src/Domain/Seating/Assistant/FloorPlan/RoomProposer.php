<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Entity\SeatingTable;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use App\Http\Exception\ApiException;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingTableRepository;
use Psl\Vec;

/** The room read off a floor plan (sc-3996). The model says what is drawn and where on the picture; the server lays it on the room as it is sized, holds each table and feature to the room editor's rules, and takes out what breaks one, with the reason. */
#[ToolContext(AssistantContext::FloorPlan)]
final readonly class RoomProposer
{
    private const array BOX = [
        'x' => ['type' => 'number', 'description' => 'Its centre, in pixels from the picture’s left.'],
        'y' => ['type' => 'number', 'description' => 'Its centre, in pixels from the picture’s top.'],
        'width' => ['type' => 'number', 'description' => 'Its own width in pixels, across it as it would measure standing level, however it is turned.'],
        'height' => ['type' => 'number', 'description' => 'Its own height in pixels, as it would measure standing level, however it is turned.'],
        'rotation' => ['type' => 'number', 'description' => 'How far its long side is turned clockwise from level, in degrees; 0 when drawn level or upright.'],
    ];

    public function __construct(
        private ToolReach $toolReach,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingTableRepository $seatingTableRepository,
        private RoomFloor $roomFloor,
        private RoomReader $roomReader,
    ) {
    }

    /** Offered only to someone who could add what it proposes, in a room that has its width and length: a plan is never without them. */
    public function hasRoomToFill(ToolScope $scope): bool
    {
        if (null === $scope->eventId) {
            return false;
        }

        try {
            return null !== $this->seatingPlanRepository->findOneForEvent($this->toolReach->event($scope->running(Permission::SeatingManage), $scope->eventId));
        } catch (ApiException $e) {
            if (ErrorCode::NotFound !== $e->errorCode) {
                throw $e;
            }

            return false;
        }
    }

    /**
     * @param list<mixed> $walls
     * @param list<mixed> $tables
     * @param list<mixed> $features
     */
    #[AssistantTool(
        name: 'propose_room',
        description: 'Proposes the room on a venue’s floor plan: the box of the room’s outer walls, every table and every stage, dance floor, bar, exit, pillar and named area, each by its place on the picture in pixels. Nothing is added to the room until the organiser accepts it.',
        access: ToolAccess::Propose,
        permission: Permission::SeatingManage,
        proposes: [
            'eventId' => ProposalField::EventId,
            'key' => ProposalField::Text,
            'item' => ProposalField::Text,
            'kind' => ProposalField::Text,
            'shape' => ProposalField::Text,
            'name' => ProposalField::Text,
            'planLabel' => ProposalField::Text,
            'seats' => ProposalField::Number,
            'widthCm' => ProposalField::Number,
            'lengthCm' => ProposalField::Number,
            'rotation' => ProposalField::Number,
            'xCm' => ProposalField::Number,
            'yCm' => ProposalField::Number,
        ],
        offeredWhen: 'hasRoomToFill',
    )]
    public function proposeRoom(
        ToolScope $scope,
        #[ToolArgument('The box of the room’s outer walls, at their inner faces, as [left, top, right, bottom] in pixels of the picture.', items: ['type' => 'number'])]
        array $walls,
        #[ToolArgument('Every table on the plan, once each.', items: [
            'type' => 'object',
            'properties' => [
                'shape' => ['type' => 'string', 'enum' => ['round', 'rectangular', 'square', 'oval', 'head', 'cocktail', 'other']],
                ...self::BOX,
                'label' => ['type' => 'string', 'description' => 'What the plan writes on or beside it, copied exactly, or empty.'],
                'seatsWritten' => ['type' => 'integer', 'description' => 'The seats the plan writes for it, or 0.'],
                'chairsDrawn' => ['type' => 'integer', 'description' => 'The chairs drawn round it, or 0.'],
            ],
            'required' => ['shape', 'x', 'y', 'width', 'height', 'label', 'seatsWritten', 'chairsDrawn'],
        ])]
        array $tables = [],
        #[ToolArgument('Every stage, dance floor, bar, exit, pillar and named area on the plan. Every door is an exit.', items: [
            'type' => 'object',
            'properties' => [
                'kind' => ['type' => 'string', 'enum' => ['stage', 'dance_floor', 'bar', 'exit', 'pillar', 'area']],
                'shape' => ['type' => 'string', 'enum' => ['rectangle', 'oval']],
                ...self::BOX,
                'name' => ['type' => 'string', 'description' => 'The name the plan writes for it, copied exactly, or empty.'],
            ],
            'required' => ['kind', 'shape', 'x', 'y', 'width', 'height', 'name'],
        ])]
        array $features = [],
    ): Proposal {
        $event = $this->toolReach->event($scope, $scope->eventId ?? throw ApiException::notFound('access.not_found'));
        $plan = $this->seatingPlanRepository->findOneForEvent($event) ?? throw ApiException::notFound('seating.no_plan');

        return $this->roomReader->read(
            $walls,
            $tables,
            $features,
            $event,
            $plan,
            $this->roomFloor->present($plan),
            $this->roomFloor->features($plan),
            Vec\map($this->seatingTableRepository->findInPlan($plan), static fn (SeatingTable $table): string => $table->getNameKey()),
        );
    }
}
