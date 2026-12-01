<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Audit\Auditor;
use App\Domain\Guest\Invitation\GuestInvitations;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\EventGate;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Http\Exception\ApiException;
use App\Locale\GuestLanguage;
use App\Locale\VisibleText;
use App\Repository\EventRepository;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use DateTimeZone;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Send on a host's message to guests (sc-3942): the message, its deliveries and its audit entry commit together, and the worker sends the queued ones. */
final readonly class GuestMessageSender
{
    public const string SENT = 'guest_message.sent';

    public const string COUNTDOWN = 'PT10S';

    public const int LATER_AHEAD_MINUTES = 5;

    public const string LATER_AHEAD = 'PT' . self::LATER_AHEAD_MINUTES . 'M';

    public function __construct(
        private GuestReach $guestReach,
        private GuestMessageRepository $guestMessageRepository,
        private EventRepository $eventRepository,
        private NotificationScheduler $notificationScheduler,
        private GuestRepository $guestRepository,
        private GuestMessageNotice $guestMessageNotice,
        private UsageMeter $usageMeter,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private BillingReadOnlyInterface $billingReadOnly,
        private GuestInvitations $guestInvitations,
    ) {
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     * @param bool                                         $again    an invitation that goes to its guests already invited too (sc-3971)
     */
    public function check(Event $event, string $choice, array $guestIds, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email], GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false): GuestMessagePlan
    {
        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event, $kind);
        [$choice, $guestIds, , $violations] = $this->audience($event, $choice, $guestIds, GuestMessageKind::Invitation === $kind ? null : $follows, $conditions);
        $violations = [...$violations, ...$this->invitationViolations($kind, $channels, GuestMessage::NOW)];

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels, $kind, $again);
        $this->assertReachable($plan, $kind);

        if ([] === $channels || Iter\contains($channels, GuestChannel::Texts)) {
            return $plan;
        }

        return $plan->withTextable(Vec\map(
            Vec\filter($this->guestReach->texts($event, $plan->deliveries), static fn (PlannedDelivery $text): bool => $text->isQueued()),
            static fn (PlannedDelivery $text): string => $text->recipientId->toRfc4122(),
        ));
    }

    /** Send now's check on a Scheduled message: its own audience and ticks, worked out as they stand now. */
    public function checkOn(Event $event, GuestMessage $message): GuestMessagePlan
    {
        $first = $message->getFollows();
        $channels = Vec\filter_nulls(Vec\map($message->getChannels(), GuestChannel::tryFrom(...)));

        return $this->plan(
            $event,
            null === $first ? $message->getAudience() : GuestMessage::CHOSEN,
            null === $first ? $message->getChosenGuestIds() : $this->recipientsOf($first),
            $message->getConditions() ?? [],
            $channels,
            $message->getKind(),
            $message->isAgain(),
        );
    }

    public function release(string $messageId, DateTimeImmutable $now): void
    {
        $row = $this->connection->fetchAssociative(
            'SELECT event_id, audience, chosen_guest_ids, conditions, channels, follows_id, created_by_id, created_by_name, kind, again FROM guest_messages WHERE id = :id AND went_at IS NULL AND outcome IS NULL FOR UPDATE',
            ['id' => $messageId],
        );

        if (false === $row) {
            return;
        }

        $event = $this->eventRepository->find(Type\string()->coerce($row['event_id'])) ?? throw new LogicException('A due guest message has no event.');
        $this->entityManager->refresh($event);
        $choice = Type\string()->coerce($row['audience']);
        $conditions = Json\typed(Type\nullable(Type\string())->coerce($row['conditions']) ?? '[]', Type\vec(Type\shape(['type' => Type\string(), 'groupId' => Type\optional(Type\nullable(Type\string()))])));
        $follows = Type\nullable(Type\string())->coerce($row['follows_id']);
        $first = null === $follows ? null : $this->guestMessageRepository->findOneOn($event, $follows);
        $guestIds = null === $first ? Json\typed(Type\string()->coerce($row['chosen_guest_ids']), Type\vec(Type\string())) : $this->recipientsOf($first);
        $choice = null === $first ? $choice : GuestMessage::CHOSEN;
        $channels = Vec\filter_nulls(Vec\map(Json\typed(Type\string()->coerce($row['channels']), Type\vec(Type\string())), GuestChannel::tryFrom(...)));
        $plan = $this->planOf($event, $choice, $guestIds, $conditions, $channels, GuestMessageKind::from(Type\string()->coerce($row['kind'])), Type\bool()->coerce($row['again']));

        if (null === $plan) {
            $this->connection->executeStatement(
                'UPDATE guest_messages SET outcome = :nobody, outcome_at = :now WHERE id = :id',
                ['nobody' => GuestMessage::NOBODY_MATCHED, 'now' => $now, 'id' => $messageId],
                ['now' => Types::DATETIME_IMMUTABLE],
            );

            return;
        }

        $audience = GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions);
        $id = Uuid::fromString($messageId);
        $scheduled = $this->notificationScheduler->scheduleFannedOut(GuestMessageNotice::NAME, $messageId, $audience, ['message' => $id->toRfc4122()], $event, $plan->emails(), $plan->texts(), $plan->whatsApp());
        $this->connection->executeStatement(
            'UPDATE guest_messages SET scheduled_notification_id = :scheduled, went_at = :now, went_check = :check WHERE id = :id',
            ['scheduled' => $scheduled->toRfc4122(), 'now' => $now, 'check' => Json\encode(self::checkOf($plan)), 'id' => $messageId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
        $this->audit($event, $id, $plan, Type\nullable(Type\string())->coerce($row['created_by_id']), Type\string()->coerce($row['created_by_name']));
    }

    public function stopped(string $messageId, string $outcome, DateTimeImmutable $now): void
    {
        $this->connection->executeStatement(
            'UPDATE guest_messages SET outcome = :outcome, outcome_at = :now WHERE id = :id AND went_at IS NULL AND outcome IS NULL',
            ['outcome' => $outcome, 'now' => $now, 'id' => $messageId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @return array<string, mixed> the check's figures, as the check answers them */
    public static function checkOf(GuestMessagePlan $plan): array
    {
        return [
            'people' => Iter\count($plan->deliveries),
            'toldByEmail' => $plan->toldByEmail(),
            'toldByTexts' => $plan->toldByTexts(),
            'toldByWhatsApp' => $plan->toldByWhatsApp(),
            'cantBeTold' => Iter\count($plan->cantBeTold()),
            'cantBeToldByTexts' => Iter\count($plan->cantBeToldByTexts()),
            'cantBeToldByWhatsApp' => Iter\count($plan->cantBeToldByWhatsApp()),
            'textsHeld' => $plan->textsHeld(),
            'whatsAppHeld' => $plan->whatsAppHeld(),
            'credits' => $plan->credits(),
        ];
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions     its own copy, kept on the message and resolved again by nothing after it goes
     * @param list<GuestChannel>                           $channels       what the host ticked; none is allowed and tells nobody, the message is on their pages all the same
     * @param ?string                                      $idempotencyKey the sender's Idempotency-Key: a send that already reached Soirely with it answers as that send, and nothing goes twice
     * @param string                                       $goes           now, at the end of the ten seconds, or at $at (sc-3963)
     * @param GuestMessageKind                             $kind           an invitation's $message is the hosts' optional note, and it has no subject (sc-3971)
     * @param bool                                         $again          an invitation that goes to its guests already invited too
     */
    public function send(Event $event, User $by, string $choice, array $guestIds, ?string $subject, string $message, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email], ?string $idempotencyKey = null, string $goes = GuestMessage::NOW, ?DateTimeImmutable $at = null, GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false): GuestMessageSent
    {
        $invitation = GuestMessageKind::Invitation === $kind;
        $subject = $invitation ? null : $subject;
        $follows = $invitation ? null : $follows;
        $fingerprint = \hash('sha256', Json\encode([$choice, $guestIds, $subject, $message, $follows, $conditions, Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value), ...GuestMessage::NOW === $goes ? [] : [$goes, $at?->format(\DATE_ATOM)], ...$invitation ? [$kind->value, $again] : []]));
        $sent = null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint);

        if (null !== $sent) {
            return $sent;
        }

        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event, $kind);
        [$choice, $guestIds, $conversation, $violations] = $this->audience($event, $choice, $guestIds, $follows, $conditions);
        $subject = null === $subject ? null : Str\trim($subject);
        $subject = '' === $subject ? null : $subject;
        $message = Str\trim($message);

        $violations = [...$violations, ...$invitation ? [...$this->noteViolations($message), ...$this->invitationViolations($kind, $channels, $goes)] : $this->contentViolations($subject, $message)];

        if (GuestMessage::LATER === $goes) {
            $violations = [...$violations, ...$this->laterViolations($event, $at)];
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $id = Uuid::v7();

        try {
            if (GuestMessage::NOW !== $goes) {
                return $this->insertDue($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $goes, $at, $kind, $again);
            }

            return $this->insert($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $kind, $again);
        } catch (UniqueConstraintViolationException $exception) {
            return (null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint)) ?? throw $exception;
        }
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     */
    private function insert(Event $event, User $by, string $choice, array $guestIds, array $conditions, array $channels, ?string $subject, string $message, Uuid $id, ?GuestMessage $conversation, ?string $idempotencyKey, string $fingerprint, GuestMessageKind $kind, bool $again): GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $kind, $again): GuestMessageSent {
            $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels, $kind, $again);
            $this->assertReachable($plan, $kind);
            $audience = GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions);
            $scheduled = $this->notificationScheduler->scheduleFannedOut(GuestMessageNotice::NAME, $id->toRfc4122(), $audience, ['message' => $id->toRfc4122()], $event, $plan->emails(), $plan->texts(), $plan->whatsApp());

            $this->connection->insert('guest_messages', [
                'id' => $id->toRfc4122(),
                'event_id' => $event->getId()->toRfc4122(),
                'audience' => $choice,
                'chosen_guest_ids' => Json\encode(GuestMessage::CHOSEN === $choice ? Vec\values($guestIds) : []),
                'conditions' => GuestMessage::CONDITIONS === $choice ? Json\encode($conditions) : null,
                'subject' => $subject,
                'body' => $message,
                'created_by_id' => $by->getId()->toRfc4122(),
                'created_by_name' => $by->getName(),
                'scheduled_notification_id' => $scheduled->toRfc4122(),
                'created_at' => $this->clock->now(),
                'follows_id' => $conversation?->getId()->toRfc4122(),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => null === $idempotencyKey ? null : $fingerprint,
                'channels' => Json\encode(Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value)),
                'went_at' => $this->clock->now(),
                'went_check' => Json\encode(self::checkOf($plan)),
                'kind' => $kind->value,
                'again' => $again,
            ], ['created_at' => Types::DATETIME_IMMUTABLE, 'went_at' => Types::DATETIME_IMMUTABLE, 'again' => Types::BOOLEAN]);

            $this->audit($event, $id, $plan, $by->getId()->toRfc4122(), $by->getName());
            $this->entityManager->flush();

            return new GuestMessageSent(
                $id,
                self::perChannel($plan, $plan->toldByEmail(), $plan->toldByTexts(), $plan->toldByWhatsApp()),
                self::perChannel($plan, Iter\count($plan->cantBeTold()), Iter\count($plan->cantBeToldByTexts()), Iter\count($plan->cantBeToldByWhatsApp())),
            );
        });
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     */
    private function insertDue(Event $event, User $by, string $choice, array $guestIds, array $conditions, array $channels, ?string $subject, string $message, Uuid $id, ?GuestMessage $conversation, ?string $idempotencyKey, string $fingerprint, string $goes, ?DateTimeImmutable $at, GuestMessageKind $kind, bool $again): GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $goes, $at, $kind, $again): GuestMessageSent {
            $this->assertReachable($this->plan($event, $choice, $guestIds, $conditions, $channels, $kind, $again), $kind);
            $now = $this->clock->now();
            $dueAt = GuestMessage::LATER === $goes && null !== $at ? $at : $now->add(new DateInterval(self::COUNTDOWN));
            $due = $this->notificationScheduler->schedule(
                GuestMessage::LATER === $goes ? GuestMessageDue::LATER : GuestMessageDue::COUNTDOWN,
                self::dueKey($id->toRfc4122()),
                $id->toRfc4122(),
                Trigger::at($dueAt),
                GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions),
                ['message' => $id->toRfc4122()],
                $event,
            );

            $this->connection->insert('guest_messages', [
                'id' => $id->toRfc4122(),
                'event_id' => $event->getId()->toRfc4122(),
                'audience' => $choice,
                'chosen_guest_ids' => Json\encode(GuestMessage::CHOSEN === $choice ? Vec\values($guestIds) : []),
                'conditions' => GuestMessage::CONDITIONS === $choice ? Json\encode($conditions) : null,
                'subject' => $subject,
                'body' => $message,
                'created_by_id' => $by->getId()->toRfc4122(),
                'created_by_name' => $by->getName(),
                'scheduled_notification_id' => $due->toRfc4122(),
                'created_at' => $now,
                'follows_id' => $conversation?->getId()->toRfc4122(),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => null === $idempotencyKey ? null : $fingerprint,
                'channels' => Json\encode(Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value)),
                'goes' => $goes,
                'goes_at' => GuestMessage::LATER === $goes ? $dueAt : null,
                'kind' => $kind->value,
                'again' => $again,
            ], ['created_at' => Types::DATETIME_IMMUTABLE, 'goes_at' => Types::DATETIME_IMMUTABLE, 'again' => Types::BOOLEAN]);

            return new GuestMessageSent($id, [], [], $dueAt);
        });
    }

    /** @return list<array{propertyPath: string, message: string, code: string}> a blank Message is refused, a blank Subject is not (sc-3942) */
    public function contentViolations(?string $subject, string $message): array
    {
        $violations = [];

        if (null !== $subject && VisibleText::tooLong($subject, GuestMessage::SUBJECT_MAXIMUM)) {
            $violations[] = $this->violation('subject', 'validation.guest_message_subject_too_long', GuestMessage::SUBJECT_MAXIMUM);
        }

        if ('' === $message) {
            $violations[] = $this->violation('message', 'validation.guest_message_required');
        } elseif (VisibleText::tooLong($message, GuestMessage::BODY_MAXIMUM)) {
            $violations[] = $this->violation('message', 'validation.guest_message_too_long', GuestMessage::BODY_MAXIMUM);
        } elseif (!MessageTokens::wellFormed($message)) {
            $violations[] = $this->violation('message', 'validation.guest_message_token_unknown');
        }

        return $violations;
    }

    /** @return list<array{propertyPath: string, message: string, code: string}> an invitation's note may be blank, never over the limit, and its braces are text (sc-3971) */
    public function noteViolations(string $note): array
    {
        return VisibleText::tooLong($note, GuestMessage::BODY_MAXIMUM) ? [$this->violation('note', 'validation.invitation_note_too_long', GuestMessage::BODY_MAXIMUM)] : [];
    }

    /**
     * An invitation goes by email and SMS only, until sc-45251 words it for WhatsApp, and it cannot be scheduled.
     *
     * @param list<GuestChannel> $channels
     *
     * @return list<array{propertyPath: string, message: string, code: string}>
     */
    private function invitationViolations(GuestMessageKind $kind, array $channels, string $goes): array
    {
        if (GuestMessageKind::Invitation !== $kind) {
            return [];
        }

        return [
            ...Iter\contains($channels, GuestChannel::WhatsApp) ? [$this->violation('channels', 'validation.invitation_whatsapp')] : [],
            ...GuestMessage::LATER === $goes ? [$this->violation('goes', 'validation.invitation_later')] : [],
        ];
    }

    /** An invitation that no ticked channel can carry to anybody is refused 422 `invitation_unreachable`, naming each guest with why: a message still goes on their pages, an invitation would go nowhere. */
    private function assertReachable(GuestMessagePlan $plan, GuestMessageKind $kind): void
    {
        if (GuestMessageKind::Invitation !== $kind || ([] !== $plan->channels && !$plan->reachesNobody())) {
            return;
        }

        $count = Iter\count($plan->deliveries);

        throw new ApiException(ErrorCode::InvitationUnreachable, $this->translator->trans('guest_message.invitation_unreachable', ['count' => $count]), members: [
            'count' => $count,
            'guests' => Vec\map($plan->deliveries, static function (PlannedDelivery $delivery) use ($plan): array {
                $untold = Vec\filter($plan->untold(), static fn (array $guest): bool => $guest['guestId'] === $delivery->recipientId->toRfc4122());

                return [
                    'guestId' => $delivery->recipientId->toRfc4122(),
                    'name' => $delivery->name,
                    'reasons' => [] === $untold ? [] : $untold[0]['reasons'],
                ];
            }),
        ]);
    }

    public static function dueKey(string $messageId): string
    {
        return 'guest_message.due:' . $messageId;
    }

    /** @return list<array{propertyPath: string, message: string, code: string}> at least five minutes ahead and before the event ends (sc-3963) */
    public function laterViolations(Event $event, ?DateTimeImmutable $at): array
    {
        return match (true) {
            null === $at => [$this->violation('at', 'validation.guest_message_later_required', code: 'later_required')],
            $at < $this->clock->now()->add(new DateInterval(self::LATER_AHEAD)) => [$this->violation('at', 'validation.guest_message_later_too_soon', self::LATER_AHEAD_MINUTES, code: 'later_too_soon')],
            $at >= ($event->getEndedAt() ?? $event->getEndsAt()) => [$this->violation('at', 'validation.guest_message_later_after_end', code: 'later_after_end')],
            default => [],
        };
    }

    private function audit(Event $event, Uuid $messageId, GuestMessagePlan $plan, ?string $byId, string $byName): void
    {
        $this->auditor->record(self::SENT, 'Event', $event->getId(), null === $byId ? Actor::System : Actor::User, null === $byId ? null : Uuid::fromString($byId), $byName, [
            'message' => [null, $messageId->toRfc4122()],
            'email' => [null, $plan->toldByEmail()],
            'sms' => [null, $plan->toldByTexts()],
            'whatsapp' => [null, $plan->toldByWhatsApp()],
            'notSent' => [null, Iter\count($plan->cantBeTold()) + Iter\count($plan->cantBeToldByTexts()) + Iter\count($plan->cantBeToldByWhatsApp())],
        ]);
    }

    /** The send this member already made on this event with this key, counted from its deliveries; the same key on a different message is a 422. */
    private function sentWith(Event $event, User $by, string $idempotencyKey, string $fingerprint): ?GuestMessageSent
    {
        $kept = $this->connection->fetchAssociative(
            'SELECT id, request_fingerprint FROM guest_messages WHERE event_id = :event AND created_by_id = :by AND idempotency_key = :key',
            ['event' => $event->getId()->toRfc4122(), 'by' => $by->getId()->toRfc4122(), 'key' => $idempotencyKey],
        );

        if (false === $kept) {
            return null;
        }

        if ($kept['request_fingerprint'] !== $fingerprint) {
            throw new ApiException(ErrorCode::IdempotencyKeyReused, 'guest_message.idempotency_key_reused');
        }

        $id = $kept['id'];

        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT channel,
                       COUNT(*) FILTER (WHERE not_sent_reason IS NULL) AS queued,
                       COUNT(*) FILTER (WHERE not_sent_reason IS NOT NULL) AS not_sent
                FROM notification_deliveries
                WHERE type = :type AND source_id = :message AND channel IN (:email, :sms, :whatsapp)
                GROUP BY channel
                SQL,
            ['type' => GuestMessageNotice::NAME, 'message' => Type\string()->coerce($id), 'email' => NotificationChannel::Email->value, 'sms' => NotificationChannel::Sms->value, 'whatsapp' => NotificationChannel::WhatsApp->value],
        );
        $queued = [];
        $notSent = [];

        foreach ($rows as $row) {
            $channel = Type\string()->coerce($row['channel']);
            $queued[$channel] = Type\int()->coerce($row['queued']);
            $notSent[$channel] = Type\int()->coerce($row['not_sent']);
        }

        return new GuestMessageSent(Uuid::fromString(Type\string()->coerce($id)), $queued, $notSent);
    }

    /** @return array<string, int> the figure for each channel that was ticked */
    private static function perChannel(GuestMessagePlan $plan, int $email, int $texts, int $whatsApp): array
    {
        return [
            ...Iter\contains($plan->channels, GuestChannel::Email) ? ['email' => $email] : [],
            ...Iter\contains($plan->channels, GuestChannel::Texts) ? ['sms' => $texts] : [],
            ...Iter\contains($plan->channels, GuestChannel::WhatsApp) ? ['whatsapp' => $whatsApp] : [],
        ];
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     */
    private function plan(Event $event, string $choice, array $guestIds, array $conditions, array $channels, GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false): GuestMessagePlan
    {
        return $this->planOf($event, $choice, $guestIds, $conditions, $channels, $kind, $again) ?? throw ApiException::validation([match ($choice) {
            GuestMessage::ALL => $this->violation('audience', 'validation.guest_message_no_guests', code: 'no_guests'),
            GuestMessage::CONDITIONS => $this->violation('conditions', 'validation.guest_message_nobody_matches', code: 'nobody_matches'),
            default => $this->violation('guestIds', 'validation.guest_message_choose_guests'),
        }]);
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     *
     * @return ?GuestMessagePlan null when it matches nobody
     */
    private function planOf(Event $event, string $choice, array $guestIds, array $conditions, array $channels, GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false): ?GuestMessagePlan
    {
        $deliveries = $this->guestReach->plan($event, GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions));

        if ([] === $deliveries) {
            return null;
        }

        $invitation = GuestMessageKind::Invitation === $kind;
        [$deliveries, $alreadyInvited, $choiceOffered] = $invitation ? $this->leftOut($event, $deliveries, $again) : [$deliveries, [], false];

        $texts = Iter\contains($channels, GuestChannel::Texts) ? $this->guestReach->texts($event, $deliveries) : [];
        $whatsApp = Iter\contains($channels, GuestChannel::WhatsApp) ? $this->guestReach->whatsApp($event, $deliveries) : [];
        [$texts, $instead] = self::whatsAppInsteadOfTexts($texts, $whatsApp);
        [$texts, $whatsApp, $credits, $after] = $this->priced($event, $texts, $whatsApp, $invitation);

        return new GuestMessagePlan($deliveries, $texts, $channels, $credits, $after, $whatsApp, $instead, [], $alreadyInvited, $choiceOffered);
    }

    /**
     * An invitation's guests already invited (sc-3971): left out unless Send again, and never when that would leave nobody, since then the send is to them.
     *
     * @param non-empty-list<PlannedDelivery> $deliveries
     *
     * @return array{non-empty-list<PlannedDelivery>, list<array<string, ?string>>, bool}
     */
    private function leftOut(Event $event, array $deliveries, bool $again): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($deliveries, static fn (PlannedDelivery $delivery): Uuid => $delivery->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $invited = static function (PlannedDelivery $delivery) use ($guests): bool {
            $guest = $guests[$delivery->recipientId->toRfc4122()] ?? null;

            return null !== $guest && !$guest->isWalkIn() && ($guest->isInvited() || !Iter\contains([null, GuestReply::NoReply], $guest->getReply()));
        };
        $already = Vec\filter($deliveries, $invited);
        $notYet = Vec\filter($deliveries, static fn (PlannedDelivery $delivery): bool => !$invited($delivery));
        $zone = new DateTimeZone($event->getTimeZone());
        $named = Vec\map($already, static function (PlannedDelivery $delivery) use ($guests, $zone): array {
            $guest = $guests[$delivery->recipientId->toRfc4122()];
            $replied = !$guest->isInvited();

            return [
                'guestId' => $delivery->recipientId->toRfc4122(),
                'name' => $delivery->name,
                'how' => $replied ? 'reply' : $guest->getInvitationMethod()?->value,
                'by' => $guest->getInvitedBy()?->getName(),
                'at' => ($replied ? $guest->getRepliedAt() : $guest->getInvitedAt())?->setTimezone($zone)->format(\DATE_ATOM),
            ];
        });

        if ([] === $notYet || [] === $already) {
            return [$deliveries, $named, false];
        }

        return [$again ? $deliveries : $notYet, $named, true];
    }

    /**
     * One phone gets one notice (sc-3954): whoever WhatsApp tells is not texted as well, so the SMS count and the credits count them once.
     *
     * @param list<PlannedDelivery> $texts
     * @param list<PlannedDelivery> $whatsApp
     *
     * @return array{list<PlannedDelivery>, int} the texts still to write, and how many people WhatsApp tells instead
     */
    private static function whatsAppInsteadOfTexts(array $texts, array $whatsApp): array
    {
        $told = Dict\from_entries(Vec\map(
            Vec\filter($whatsApp, static fn (PlannedDelivery $message): bool => $message->isQueued()),
            static fn (PlannedDelivery $message): array => [$message->recipientId->toRfc4122(), true],
        ));
        $replaced = static fn (PlannedDelivery $text): bool => $text->isQueued() && isset($told[$text->recipientId->toRfc4122()]);

        return [Vec\filter($texts, static fn (PlannedDelivery $text): bool => !$replaced($text)), Iter\count(Vec\filter($texts, $replaced))];
    }

    /**
     * Each queued text and WhatsApp message is priced as its guest will get it, texts first, each in the guests' order, against what the credits cover (sc-3946, sc-110578): the ones they cannot cover are held, never dropped, and the send is not refused.
     *
     * @param list<PlannedDelivery> $texts
     * @param list<PlannedDelivery> $whatsApp
     *
     * @return array{list<PlannedDelivery>, list<PlannedDelivery>, int, int} the texts, the WhatsApp messages, what the ones that go take, and the credits free after them
     */
    private function priced(Event $event, array $texts, array $whatsApp, bool $invitation = false): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($texts, static fn (PlannedDelivery $text): Uuid => $text->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $uses = [];
        $at = [];

        foreach ($texts as $index => $text) {
            $guest = $guests[$text->recipientId->toRfc4122()] ?? null;
            $preview = !$text->isQueued() || null === $guest ? null : $this->guestMessageNotice->smsPreview($event, $guest, GuestLanguage::forMessage($guest), $invitation);
            $use = null === $preview ? null : SmsMeteredUse::of($text->address, $preview->count->parts);

            if (null !== $use) {
                $uses[] = $use;
                $at[] = ['sms', $index];
            }
        }

        foreach ($whatsApp as $index => $message) {
            $use = $message->isQueued() ? WhatsAppMeteredUse::of($message->address, $this->whatsAppNoticeTemplate->category) : null;

            if (null !== $use) {
                $uses[] = $use;
                $at[] = ['whatsapp', $index];
            }
        }

        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), $uses);

        foreach ($at as $position => [$channel, $index]) {
            if ($forecast->covered[$position]) {
                continue;
            }

            if ('sms' === $channel) {
                $texts[$index] = $texts[$index]->heldForCredits();
            } else {
                $whatsApp[$index] = $whatsApp[$index]->heldForCredits();
            }
        }

        return [$texts, $whatsApp, $forecast->credits, $forecast->creditsAfter];
    }

    /** @return list<string> a follow-up goes to whom the conversation's first message went, not to its audience worked out again */
    private function recipientsOf(GuestMessage $first): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT DISTINCT recipient_id FROM notification_deliveries WHERE source_id = :message AND recipient_kind = :guest',
            ['message' => $first->getId()->toRfc4122(), 'guest' => NotificationAudienceKind::Guest->value],
        ));
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     *
     * @return array{string, list<string>, ?GuestMessage, list<array{propertyPath: string, message: string, code: string}>}
     */
    private function audience(Event $event, string $choice, array $guestIds, ?string $follows, array $conditions): array
    {
        if (null !== $follows) {
            $conversation = $this->guestMessageRepository->findOneOn($event, $follows)?->conversation();

            return null === $conversation
                ? [$choice, [], null, [$this->violation('follows', 'validation.guest_message_follows_unknown')]]
                : [GuestMessage::CHOSEN, $this->recipientsOf($conversation), $conversation, []];
        }

        if (GuestMessage::CONDITIONS === $choice) {
            return [$choice, [], null, [] === $conditions ? [$this->violation('conditions', 'validation.guest_message_conditions_required', code: 'conditions_required')] : []];
        }

        $guestIds = self::uuids($guestIds);

        return [$choice, $guestIds, null, GuestMessage::CHOSEN === $choice && [] === $guestIds ? [$this->violation('guestIds', 'validation.guest_message_choose_guests')] : []];
    }

    /**
     * @param list<string> $guestIds
     *
     * @return list<string>
     */
    private static function uuids(array $guestIds): array
    {
        return Vec\values(Vec\filter($guestIds, Uuid::isValid(...)));
    }

    /** A Draft can't send yet, and a finished event only for 30 days after it ended; a paused one can, so the host can say why. An invitation goes only while the event's phase allows invite (sc-3788). */
    private function assertCanSend(Event $event, GuestMessageKind $kind = GuestMessageKind::Message): void
    {
        if (GuestMessageKind::Invitation === $kind) {
            $this->guestInvitations->assertInvitable($event);
        }

        $now = $this->clock->now();
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
        $key = match (true) {
            EventPhase::Draft === $phase => 'guest_message.event_draft',
            EventPhase::Finished === $phase && $now >= ($event->getEndedAt() ?? $event->getEndsAt())->add(new DateInterval(EventGate::HOST_MESSAGES_AFTER_END)) => 'guest_message.event_ended',
            default => null,
        };

        if (null !== $key) {
            throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans($key), members: ['phase' => $phase->value]);
        }
    }

    /** @return array{propertyPath: string, message: string, code: string} */
    public function violation(string $path, string $key, ?int $count = null, string $code = 'validation_failed'): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, null === $count ? [] : ['count' => $count]),
            'code' => $code,
        ];
    }
}
