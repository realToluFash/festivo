<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ProposalChecker;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Messaging\Audience\GuestConditions;
use App\Domain\Messaging\EventGate;
use App\Domain\Messaging\GuestMessages\MessageTokens;
use App\Entity\Event;
use App\Entity\GuestGroup;
use App\Entity\GuestMessage;
use App\Enum\AssistantContext;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\GuestConditionType;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use App\Http\Exception\ApiException;
use App\Locale\VisibleText;
use App\Repository\GuestGroupRepository;
use DateInterval;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The assistant's draft of a message (sc-3994): an audience the composer offers, counted by the server now, and a Subject and Message holding only Insert's tokens. Anything else leaves the draft out whole; nothing is sent, scheduled or saved. */
#[ToolContext(AssistantContext::Messages)]
final readonly class MessageProposer
{
    private const string BRACED = '/\{(?<name>[^{}]*)\}/u';

    private const string GUEST_REFERENCE = '/(?<![\p{L}\p{N}_])g\d+(?![\p{L}\p{N}_])/u';

    public function __construct(
        private ToolReach $toolReach,
        private GuestConditions $guestConditions,
        private GuestGroupRepository $guestGroupRepository,
        private ClockInterface $clock,
    ) {
    }

    /** Offered only where a draft could be used: to someone who manages messages, on an event whose Messages is open to writing. */
    public function messagesOpen(ToolScope $scope): bool
    {
        if (null === $scope->eventId) {
            return false;
        }

        try {
            $event = $this->toolReach->event($scope->running(Permission::MessagesManage), $scope->eventId);
        } catch (ApiException $e) {
            if (ErrorCode::NotFound !== $e->errorCode) {
                throw $e;
            }

            return false;
        }

        return $this->writable($event);
    }

    /** @param list<mixed> $conditions */
    #[AssistantTool(
        name: 'propose_message',
        description: 'Drafts one message for the organiser to review in Messages: who it is for, as all guests or the guests matching every condition, an optional subject, and the message, using only the tokens {greeting}, {event}, {date} and {hosts}. Nothing is sent, scheduled or saved: the organiser edits and sends it themselves.',
        access: ToolAccess::Propose,
        permission: Permission::MessagesManage,
        proposes: [
            'eventId' => ProposalField::EventId,
            'conditions' => ProposalField::Conditions,
            'count' => ProposalField::Number,
            'subject' => ProposalField::Text,
            'message' => ProposalField::Text,
        ],
        offeredWhen: 'messagesOpen',
    )]
    public function proposeMessage(
        ToolScope $scope,
        #[ToolArgument('The event’s id.')]
        Uuid $eventId,
        #[ToolArgument('The message, in the organiser’s language, with {greeting}, {event}, {date} and {hosts} where each guest’s own value goes.')]
        string $message,
        #[ToolArgument('Who it is for: every condition a guest must match. None is all guests.', items: [
            'type' => 'object',
            'properties' => [
                'type' => ['type' => 'string', 'enum' => ['replied', 'notReplied', 'coming', 'notComing', 'notSure', 'inGroup', 'invited', 'notInvited', 'hasEmail', 'hasMobile']],
                'groupId' => ['type' => ['string', 'null'], 'description' => 'For inGroup only: the group’s id, or null for guests in no group.'],
            ],
            'required' => ['type'],
        ])]
        array $conditions = [],
        #[ToolArgument('A short subject, in the organiser’s language, with no tokens; empty for none.')]
        string $subject = '',
    ): Proposal {
        $event = $this->toolReach->event($scope, $eventId);
        $leftOut = static fn (string $reason): Proposal => new Proposal([], [['part' => ['eventId' => $eventId->toRfc4122()], 'reason' => $reason]]);
        $audience = $this->audience($event, $conditions);

        if (null === $audience) {
            return $leftOut(ProposalChecker::INCOMPLETE);
        }

        if (!$this->reachesGroups($event, $audience)) {
            return $leftOut(ProposalChecker::OUT_OF_REACH);
        }

        $subject = VisibleText::trim($subject);
        $body = self::tokened(VisibleText::trim($message));

        if (null === $body || '' === $body || !self::plain($subject) || Regex\matches($subject, self::BRACED) || VisibleText::tooLong($subject, GuestMessage::SUBJECT_MAXIMUM) || VisibleText::tooLong($body, GuestMessage::BODY_MAXIMUM)) {
            return $leftOut(ProposalChecker::INCOMPLETE);
        }

        return new Proposal([[
            'eventId' => $eventId->toRfc4122(),
            'conditions' => [] === $audience ? [] : $this->guestConditions->shown($event, $audience),
            'count' => Iter\count($this->guestConditions->matching($event, [] === $audience ? null : $audience)),
            'subject' => $subject,
            'message' => $body,
        ]]);
    }

    private function writable(Event $event): bool
    {
        $now = $this->clock->now();

        return match (EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
            EventPhase::Draft => false,
            EventPhase::Finished => $now < ($event->getEndedAt() ?? $event->getEndsAt())->add(new DateInterval(EventGate::HOST_MESSAGES_AFTER_END)),
            default => true,
        };
    }

    /**
     * @param list<mixed> $conditions
     *
     * @return ?list<array{type: string, groupId?: ?string}> null when a condition is not one Guests who… offers
     */
    private function audience(Event $event, array $conditions): ?array
    {
        $audience = [];

        foreach ($conditions as $condition) {
            if (!\is_array($condition) || [] !== Vec\filter(Vec\keys($condition), static fn (int|string $key): bool => !Iter\contains(['type', 'groupId'], $key))) {
                return null;
            }

            $type = \is_string($condition['type'] ?? null) ? GuestConditionType::tryFrom($condition['type']) : null;
            $groupId = $condition['groupId'] ?? null;

            if (null === $type || (GuestConditionType::InGroup !== $type && null !== $groupId) || (null !== $groupId && !\is_string($groupId))) {
                return null;
            }

            $audience[] = GuestConditionType::InGroup === $type ? ['type' => $type->value, 'groupId' => $groupId] : ['type' => $type->value];
        }

        return $audience;
    }

    /** @param list<array{type: string, groupId?: ?string}> $audience */
    private function reachesGroups(Event $event, array $audience): bool
    {
        $named = Vec\filter_nulls(Vec\map($audience, static fn (array $condition): ?string => $condition['groupId'] ?? null));

        if (!Iter\all($named, Uuid::isValid(...))) {
            return false;
        }

        $found = Vec\map(
            Vec\filter($this->guestGroupRepository->findEverIn($event, Vec\unique($named)), static fn (GuestGroup $group): bool => !$group->isDeleted()),
            static fn (GuestGroup $group): string => $group->getId()->toRfc4122(),
        );

        return Iter\all($named, static fn (string $id): bool => Iter\contains($found, Uuid::fromString($id)->toRfc4122()));
    }

    /** The message with each of Insert's tokens marked as Insert marks it; null when it holds any other braces, a mark of its own, or a guest's reference. */
    private static function tokened(string $message): ?string
    {
        if (!self::plain($message)) {
            return null;
        }

        $marked = Regex\replace_with($message, self::BRACED, static fn (array $match): string => Iter\contains(MessageTokens::INSERTABLE, $match['name'] ?? '') ? MessageTokens::token($match['name'] ?? '') : $match[0]);

        return Regex\matches($marked, self::BRACED) || !MessageTokens::wellFormed($marked) ? null : $marked;
    }

    /** Neither a token's mark the model wrote itself nor a guest's reference (sc-3984), which no guest would read as their own name. */
    private static function plain(string $text): bool
    {
        return !Str\contains($text, MessageTokens::OPEN) && !Str\contains($text, MessageTokens::CLOSE) && !Regex\matches($text, self::GUEST_REFERENCE);
    }
}
