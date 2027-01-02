<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestReplies;

use App\Domain\Messaging\Audience\MemberAudienceResolver;
use App\Domain\Messaging\Conversations\ConversationSection;
use App\Domain\Messaging\Conversations\GuestConversationQuery;
use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Domain\Messaging\Interfaces\MealsNotChosenInterface;
use App\Domain\Messaging\Interfaces\NotSeatedInterface;
use App\Domain\Messaging\MemberNotices\MemberDeliveryEraser;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Entity\Event;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationPriority;
use App\Enum\Permission;
use App\Repository\EventMuteRepository;
use Closure;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\DependencyInjection\Attribute\AutowireServiceClosure;
use Symfony\Component\Uid\Uuid;

/**
 * @phpstan-type WaitingGuest array{name: string, at: DateTimeImmutable}
 * @phpstan-type EventSection array{event: Event, tally: Model\GuestReplyTally, waiting: list<WaitingGuest>, canReadMessages: bool}
 */
final readonly class GuestRepliesSummary extends GuestRepliesType
{
    public const string NAME = 'guest_replies.summary';

    /** An event's section adds who is not seated and who has not chosen a meal from this long before it starts. */
    public const string EVENT_WEEK = 'P7D';

    public function __construct(
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private GuestReplyLog $guestReplyLog,
        private GuestReplyWording $guestReplyWording,
        private GuestConversationQuery $guestConversationQuery,
        private GuestRepliesUnsubscribe $guestRepliesUnsubscribe,
        /** @var Closure(): MemberAudienceResolver resolved only when a summary is rendered, so the registry builds without the access layer */
        #[AutowireServiceClosure(MemberAudienceResolver::class)]
        private Closure $memberAudienceResolver,
        private EventMuteRepository $eventMuteRepository,
        private MealsNotChosenInterface $mealsNotChosen,
        private NotSeatedInterface $notSeated,
        /** @var Closure(): WaitingForCredits resolved only when a summary is rendered, as it reaches the registry through the automatic sends */
        #[AutowireServiceClosure(WaitingForCredits::class)]
        private Closure $waitingForCredits,
        private ClockInterface $clock,
        #[Autowire(env: 'CORS_WEB_ORIGIN')]
        private string $webOrigin,
    ) {
    }

    public function name(): string
    {
        return self::NAME;
    }

    public function priority(): NotificationPriority
    {
        return NotificationPriority::Normal;
    }

    public function channels(): array
    {
        return [NotificationChannel::Email];
    }

    public function collapseKey(array $payload): ?string
    {
        return null;
    }

    public function thread(array $payload): ?string
    {
        return null;
    }

    public function isStillDue(array $payload, ?Uuid $recipient = null): bool
    {
        return null === $recipient || [] !== $this->sections(self::organisationId($payload), $recipient);
    }

    public function render(NotificationChannel $channel, Recipient $recipient, array $payloads): RenderedNotification
    {
        $organisationId = self::organisationId(Iter\last($payloads));
        $sections = $this->sections($organisationId, $recipient->id);
        if ([] === $sections) {
            throw new LogicException('Nothing unseen is left after it was found still due.');
        }

        $first = $sections[0];
        $locale = $recipient->locale;
        $zone = $this->zoneOf($recipient->id);
        $origin = Str\trim_right($this->webOrigin, '/');
        $since = $this->lastSummaryAt($organisationId, $recipient->id) ?? $this->clock->now();

        foreach ($sections as $section) {
            foreach ([Iter\last($section['tally']->rows)?->at, Iter\last($section['waiting'])['at'] ?? null] as $oldest) {
                $since = null !== $oldest && $oldest < $since ? $oldest : $since;
            }
        }

        $body = [
            $this->guestReplyWording->line('guestReplies.email.heading', [], $locale),
            '',
            $this->guestReplyWording->line('guestReplies.email.opening', ['date' => $this->guestReplyWording->date($since, $zone, $locale)], $locale),
        ];

        foreach ($sections as $section) {
            $body = [...$body, '', ...$this->section($section, $locale, $origin)];
        }

        $body = [
            ...$body,
            '',
            $this->guestReplyWording->line('guestReplies.email.footer', ['organisation' => $first['event']->getOrganisation()->getName()], $locale),
            $this->link('guestReplies.email.turnOff', $this->guestRepliesUnsubscribe->url($recipient->id), $locale),
            $this->link('guestReplies.email.settings', $origin . '/app/account/notifications', $locale),
        ];

        return new RenderedNotification(
            $this->subject($sections, $locale),
            Str\join($body, "\n"),
            unsubscribe: $this->guestRepliesUnsubscribe->url($recipient->id),
            headed: true,
        );
    }

    /** @param non-empty-list<EventSection> $sections */
    private function subject(array $sections, string $locale): string
    {
        $replying = Vec\filter($sections, static fn (array $section): bool => $section['tally']->replies() > 0);
        $replies = Iter\reduce($replying, static fn (int $sum, array $section): int => $sum + $section['tally']->replies(), 0);
        $event = $sections[0]['event']->getName();

        return match (true) {
            1 === Iter\count($replying) => $this->guestReplyWording->line('guestReplies.email.subject.event', ['event' => $replying[0]['event']->getName(), 'count' => $replies], $locale),
            $replies > 0 => $this->guestReplyWording->line('guestReplies.email.subject.events', ['count' => $replies], $locale),
            1 === Iter\count($sections) => $this->guestReplyWording->line('guestReplies.email.subject.eventSummary', ['event' => $event], $locale),
            default => $this->guestReplyWording->line('guestReplies.email.subject.eventsSummary', [], $locale),
        };
    }

    /**
     * @param EventSection $section
     *
     * @return list<string>
     */
    private function section(array $section, string $locale, string $origin): array
    {
        ['event' => $event, 'tally' => $tally, 'waiting' => $waitingForAnswer, 'canReadMessages' => $canReadMessages] = $section;
        $eventId = $event->getId()->toRfc4122();
        $lines = [$event->getName(), $this->guestReplyWording->date($event->getStartsAt(), $event->getTimeZone(), $locale)];
        $counts = $tally->byCount();

        foreach (['coming', 'notComing', 'maybe', 'changed'] as $count) {
            if (isset($counts[$count])) {
                $lines[] = $this->guestReplyWording->line('guestReplies.email.count.' . $count, ['count' => Iter\count($counts[$count])], $locale);
                $lines[] = $this->guestReplyWording->names($counts[$count], $locale);
            }
        }

        $waiting = $this->stillWaiting($eventId);

        if ($waiting > 0) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.waiting', ['count' => $waiting], $locale);
            $replyBy = $event->getReplyBy();

            if (null !== $replyBy) {
                $closes = new DateTimeImmutable($replyBy->format('Y-m-d') . ' 23:59:59', new DateTimeZone($event->getTimeZone()));
                $key = $this->clock->now() >= $closes ? 'guestReplies.email.repliesClosed' : 'guestReplies.email.repliesClose';
                $lines[] = $this->guestReplyWording->line($key, ['replyBy' => $this->guestReplyWording->date($closes, $event->getTimeZone(), $locale)], $locale);
            }
        }

        if (isset($counts['needs'])) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.needs', [], $locale);
            $lines[] = $this->guestReplyWording->names($counts['needs'], $locale);
        }

        if (isset($counts['flagged'])) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.flagged', [], $locale);
            $lines[] = $this->guestReplyWording->names($counts['flagged'], $locale);
            $lines[] = $this->guestReplyWording->line('guestReplies.email.flaggedFix', [], $locale);
        }

        $held = $canReadMessages ? ($this->waitingForCredits)()->toGuestsOn($event) : 0;

        if ($held > 0) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.waitingForCredits', ['count' => $held], $locale);
            $lines[] = $this->guestReplyWording->line('guestReplies.email.waitingForCreditsNote', [], $locale);
        }

        $eventWeek = $this->inEventWeek($event);
        $unseated = $eventWeek ? Iter\count($this->notSeated->people($event)) : 0;
        $unchosen = $eventWeek ? Iter\count($this->mealsNotChosen->people($event)) : 0;

        if ($unseated > 0) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.notSeated', ['count' => $unseated], $locale);
        }

        if ($unchosen > 0) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.noMealChosen', ['count' => $unchosen], $locale);
        }

        if ([] !== $waitingForAnswer) {
            $lines[] = $this->guestReplyWording->line('guestReplies.email.waitingForAnswer', ['count' => Iter\count($waitingForAnswer)], $locale);
            $lines[] = $this->guestReplyWording->names(Vec\map($waitingForAnswer, static fn (array $guest): string => $guest['name']), $locale);
            $lines[] = $this->link('guestReplies.email.openMessages', $origin . '/app/events/' . $eventId . '/messages', $locale);
        }

        $lines[] = $this->link('guestReplies.email.openGuestList', $origin . '/app/events/' . $eventId . '/guests', $locale);

        return $lines;
    }

    /** @return list<EventSection> soonest event first */
    private function sections(Uuid $organisationId, Uuid $userId): array
    {
        // A summary whose record was erased covered everything up to then, so with none left it reaches no further back than the records do.
        $last = $this->lastSummaryAt($organisationId, $userId) ?? $this->clock->now()->sub(new DateInterval(MemberDeliveryEraser::KEPT_FOR));
        $eventIds = $this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT c.event_id
                FROM guest_reply_changes c
                JOIN events e ON e.id = c.event_id
                WHERE e.organisation_id = :organisation AND c.created_at >= :last
                UNION
                SELECT i.event_id
                FROM inbound_messages i
                JOIN events e ON e.id = i.event_id
                WHERE e.organisation_id = :organisation AND i.channel = :page AND i.kind = :words
                  AND i.received_at >= :last
                SQL,
            ['organisation' => $organisationId->toRfc4122(), 'last' => $last, 'page' => InboundChannel::Page->value, 'words' => InboundKind::Message->value],
            ['last' => Types::DATETIME_IMMUTABLE],
        );
        $sections = [];

        foreach ($eventIds as $eventId) {
            $eventId = Type\string()->coerce($eventId);
            $event = $this->entityManager->find(Event::class, $eventId);

            if (null === $event || !$this->canSee($organisationId, $event, $userId) || [] !== $this->eventMuteRepository->findMutedAmong($eventId, [$userId])) {
                continue;
            }

            $looked = $this->guestReplyLog->lookedAt($userId, $eventId);
            $from = null !== $looked && $looked > $last ? $looked : $last;
            $tally = $this->guestReplyLog->after($eventId, $from);
            $canReadMessages = $this->canSee($organisationId, $event, $userId, Permission::MessagesRead);
            $waiting = $canReadMessages ? $this->waitingForAnswer($eventId, $last) : [];

            if (!$tally->isEmpty() || [] !== $waiting) {
                $sections[] = ['event' => $event, 'tally' => $tally, 'waiting' => $waiting, 'canReadMessages' => $canReadMessages];
            }
        }

        return Vec\sort_by($sections, static fn (array $section): int => $section['event']->getStartsAt()->getTimestamp());
    }

    /** @return list<WaitingGuest> */
    private function waitingForAnswer(string $eventId, DateTimeImmutable $since): array
    {
        $zone = new DateTimeZone('UTC');
        $waiting = [];

        foreach ($this->guestConversationQuery->withPageMessagesSince($eventId, $since) as $row) {
            $wroteAt = new DateTimeImmutable($row['wrote_at'], $zone);
            $answeredAt = null === $row['answered_at'] ? null : new DateTimeImmutable($row['answered_at'], $zone);
            $doneAt = null === $row['done_at'] ? null : new DateTimeImmutable($row['done_at'], $zone);

            if (ConversationSection::NeedsYou === ConversationSection::ofPerson($wroteAt, $answeredAt, $doneAt)) {
                $waiting[] = ['name' => $row['name'], 'at' => $wroteAt];
            }
        }

        return $waiting;
    }

    private function canSee(Uuid $organisationId, Event $event, Uuid $userId, Permission $permission = Permission::GuestsRead): bool
    {
        return null !== ($this->memberAudienceResolver)()->recipient(Audience::memberOfEvent($organisationId, $event->getId(), $permission, $userId), $userId);
    }

    private function lastSummaryAt(Uuid $organisationId, Uuid $userId): ?DateTimeImmutable
    {
        $at = $this->connection->fetchOne(
            <<<'SQL'
                SELECT MAX(d.finished_at)
                FROM notification_deliveries d
                JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                WHERE d.type = :type AND d.recipient_id = :user AND d.status = :sent AND s.organisation_id = :organisation
                SQL,
            ['type' => self::NAME, 'user' => $userId->toRfc4122(), 'sent' => NotificationDeliveryStatus::Sent->value, 'organisation' => $organisationId->toRfc4122()],
        );

        return null === $at || false === $at ? null : new DateTimeImmutable(Type\string()->coerce($at), new DateTimeZone('UTC'));
    }

    private function stillWaiting(string $eventId): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(*) FROM guests
                WHERE event_id = :event AND host_id IS NULL AND removed_at IS NULL AND invited_at IS NOT NULL AND (reply IS NULL OR reply = 'noReply')
                SQL,
            ['event' => $eventId],
        ));
    }

    private function inEventWeek(Event $event): bool
    {
        $now = $this->clock->now();

        return $now < $event->getStartsAt() && $now >= $event->getStartsAt()->sub(new DateInterval(self::EVENT_WEEK));
    }

    private function zoneOf(Uuid $userId): string
    {
        return Type\nullable(Type\string())->coerce($this->connection->fetchOne('SELECT timezone FROM users WHERE id = :id', ['id' => $userId->toRfc4122()]) ?: null) ?? 'UTC';
    }

    private function link(string $label, string $url, string $locale): string
    {
        return $this->guestReplyWording->line('guestReplies.email.link', ['label' => $this->guestReplyWording->line($label, [], $locale), 'url' => $url], $locale);
    }

    /** @param array<string, mixed> $payload */
    private static function organisationId(array $payload): Uuid
    {
        return Uuid::fromString(Type\string()->coerce($payload['organisationId'] ?? ''));
    }
}
