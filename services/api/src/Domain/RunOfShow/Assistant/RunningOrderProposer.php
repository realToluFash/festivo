<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\RunOfShow\ScheduleRules;
use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use App\Http\Exception\ApiException;
use App\Http\Exception\ShapeRefusal;
use App\Locale\VisibleText;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * The assistant's running order (sc-3995): items to add and items to move, each a line the organiser accepts alone through the schedule's own routes. A move changes only an item's start and length, and the rest of the line is the item's own, so no line can rename it; nothing deletes. The server takes out each line epic 33 would refuse, with its reason.
 *
 * @phpstan-type Line array{eventId: string, itemId: string, version: int, startsAt: string, lengthMinutes: int, title: string, place: string, ownerName: string, ownerRole: string, wasStartsAt: string, wasLengthMinutes: int}
 */
#[ToolContext(AssistantContext::Schedule)]
final readonly class RunningOrderProposer
{
    public const string OUTSIDE = 'assistant.left_out.schedule.outside';
    public const string LIMITS = 'assistant.left_out.schedule.limits';
    public const string FIXED = 'assistant.left_out.schedule.fixed';
    public const string FULL = 'assistant.left_out.schedule.full';

    /** A line's length when the item has none, since a proposal's number is never empty. */
    public const int NO_LENGTH = -1;

    private const string LOCAL_TIME = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/';

    public function __construct(
        private ToolReach $toolReach,
        private ScheduleItemRepository $scheduleItemRepository,
    ) {
    }

    /** Offered only to someone who could save what it proposes on this event. */
    public function maySchedule(ToolScope $scope): bool
    {
        if (null === $scope->eventId) {
            return false;
        }

        try {
            $this->toolReach->event($scope->running(Permission::RunOfShowManage), $scope->eventId);
        } catch (ApiException $e) {
            if (ErrorCode::NotFound !== $e->errorCode) {
                throw $e;
            }

            return false;
        }

        return true;
    }

    /**
     * @param list<mixed> $additions
     * @param list<mixed> $moves
     */
    #[AssistantTool(
        name: 'propose_running_order',
        description: 'Proposes a running order: items to add, each with its start, length, title, place and owner; and existing items to move, by id, each with its new start and length. It cannot delete or rename an item. Nothing is saved until the organiser accepts a line.',
        access: ToolAccess::Propose,
        permission: Permission::RunOfShowManage,
        proposes: [
            'eventId' => ProposalField::EventId,
            'itemId' => ProposalField::Text,
            'version' => ProposalField::Number,
            'startsAt' => ProposalField::Text,
            'lengthMinutes' => ProposalField::Number,
            'title' => ProposalField::Text,
            'place' => ProposalField::Text,
            'ownerName' => ProposalField::Text,
            'ownerRole' => ProposalField::Text,
            'wasStartsAt' => ProposalField::Text,
            'wasLengthMinutes' => ProposalField::Number,
        ],
        offeredWhen: 'maySchedule',
    )]
    public function proposeRunningOrder(
        ToolScope $scope,
        #[ToolArgument('The event’s id.')]
        Uuid $eventId,
        #[ToolArgument('Each item to add.', items: [
            'type' => 'object',
            'properties' => [
                'startsAt' => ['type' => 'string', 'description' => 'When it starts, in the event’s time zone, as YYYY-MM-DDTHH:MM.'],
                'lengthMinutes' => ['type' => 'integer', 'description' => 'How long it lasts, in minutes.'],
                'title' => ['type' => 'string', 'description' => 'Its title, in the organiser’s language.'],
                'place' => ['type' => 'string', 'description' => 'Where it happens, a place the schedule has where one fits, or empty.'],
                'ownerName' => ['type' => 'string', 'description' => 'Who runs it, or empty.'],
                'ownerRole' => ['type' => 'string', 'description' => 'Their role, or empty.'],
            ],
            'required' => ['startsAt', 'lengthMinutes', 'title'],
        ])]
        array $additions = [],
        #[ToolArgument('Each existing item to move, by its id from the schedule.', items: [
            'type' => 'object',
            'properties' => [
                'itemId' => ['type' => 'string', 'description' => 'The item’s id from the schedule.'],
                'startsAt' => ['type' => 'string', 'description' => 'Its new start, in the event’s time zone, as YYYY-MM-DDTHH:MM.'],
                'lengthMinutes' => ['type' => 'integer', 'description' => 'How long it lasts, in minutes.'],
            ],
            'required' => ['itemId', 'startsAt', 'lengthMinutes'],
        ])]
        array $moves = [],
    ): Proposal {
        if ([] === $additions && [] === $moves) {
            throw new ShapeRefusal('args.additions');
        }

        $event = $this->toolReach->event($scope, $eventId);
        $items = Dict\from_entries(Vec\map($this->scheduleItemRepository->findOnEvent($event), static fn (ScheduleItem $item): array => [$item->getId()->toRfc4122(), $item]));
        $lines = [];
        $leftOut = [];
        $out = static function (mixed $part, string $reason) use (&$leftOut): void {
            $leftOut[] = ['part' => $part, 'reason' => $reason];
        };
        $moved = [];

        foreach ($moves as $one) {
            if (!Type\shape(['itemId' => Type\string(), 'startsAt' => Type\string(), 'lengthMinutes' => Type\int()], allowUnknownFields: true)->matches($one) || Iter\contains_key($moved, $one['itemId'])) {
                $out($one, ProposalChecker::INCOMPLETE);

                continue;
            }

            $item = $items[$one['itemId']] ?? null;

            if (null === $item) {
                $out($one, ProposalChecker::OUT_OF_REACH);

                continue;
            }

            $moved[$one['itemId']] = true;
            $line = self::line($eventId, $item, $one['startsAt'], $one['lengthMinutes']);
            $reason = $item->isFixedTime() ? self::FIXED : self::refusalOf($event, $line);

            if (null !== $reason) {
                $out($line, $reason);

                continue;
            }

            $lines[] = $line;
        }

        $room = ScheduleItem::PER_EVENT_MAXIMUM - Iter\count($items);
        $added = [];

        foreach ($additions as $one) {
            if (!Type\shape(['startsAt' => Type\string(), 'lengthMinutes' => Type\int(), 'title' => Type\string()], allowUnknownFields: true)->matches($one)) {
                $out($one, ProposalChecker::INCOMPLETE);

                continue;
            }

            $text = static fn (string $field): ?string => \is_array($one) && \is_string($one[$field] ?? null) ? Str\trim($one[$field]) : null;
            $line = [
                'eventId' => $eventId->toRfc4122(),
                'itemId' => '',
                'version' => 0,
                'startsAt' => Str\trim($one['startsAt']),
                'lengthMinutes' => $one['lengthMinutes'],
                'title' => Str\trim($one['title']),
                'place' => $text('place') ?? '',
                'ownerName' => $text('ownerName') ?? '',
                'ownerRole' => $text('ownerRole') ?? '',
                'wasStartsAt' => '',
                'wasLengthMinutes' => self::NO_LENGTH,
            ];
            $reason = self::refusalOf($event, $line);

            if (null !== $reason) {
                $out($line, $reason);

                continue;
            }

            $added[] = $line;
        }

        $added = Vec\sort_by($added, static fn (array $line): string => $line['startsAt']);

        foreach ($added as $at => $line) {
            if ($at >= $room) {
                $out($line, self::FULL);

                continue;
            }

            $lines[] = $line;
        }

        return new Proposal(Vec\sort_by($lines, static fn (array $line): string => $line['startsAt']), $leftOut);
    }

    /** @return Line */
    private static function line(Uuid $eventId, ScheduleItem $item, string $startsAt, int $lengthMinutes): array
    {
        return [
            'eventId' => $eventId->toRfc4122(),
            'itemId' => $item->getId()->toRfc4122(),
            'version' => $item->getVersion(),
            'startsAt' => Str\trim($startsAt),
            'lengthMinutes' => $lengthMinutes,
            'title' => $item->getTitle(),
            'place' => $item->getPlace() ?? '',
            'ownerName' => $item->getOwnerName() ?? '',
            'ownerRole' => $item->getOwnerRole() ?? '',
            'wasStartsAt' => $item->getStartsAt()->format('Y-m-d\TH:i'),
            'wasLengthMinutes' => $item->getLengthMinutes() ?? self::NO_LENGTH,
        ];
    }

    /**
     * What epic 33's form would refuse the line for (sc-3893), the times first.
     *
     * @param Line $line
     */
    private static function refusalOf(Event $event, array $line): ?string
    {
        $start = Regex\matches($line['startsAt'], self::LOCAL_TIME)
            ? DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $line['startsAt'], new DateTimeZone('UTC'))
            : false;

        if (false === $start || $start->format('Y-m-d\TH:i') !== $line['startsAt']) {
            return self::LIMITS;
        }

        if (!ScheduleRules::fits($event, $start)) {
            return self::OUTSIDE;
        }

        $over = static fn (string $text, int $maximum): bool => VisibleText::tooLong($text, $maximum);

        return match (true) {
            '' === $line['title'],
            $line['lengthMinutes'] < 0,
            $line['lengthMinutes'] > ScheduleItem::LENGTH_MAXIMUM,
            $over($line['title'], ScheduleItem::TITLE_MAXIMUM),
            $over($line['place'], ScheduleItem::PLACE_MAXIMUM),
            $over($line['ownerName'], ScheduleItem::OWNER_NAME_MAXIMUM),
            $over($line['ownerRole'], ScheduleItem::OWNER_ROLE_MAXIMUM) => self::LIMITS,
            default => null,
        };
    }
}
