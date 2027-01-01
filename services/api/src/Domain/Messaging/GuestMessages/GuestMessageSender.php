<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\Model\UsageForecast;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\ChangeNotices\ToldDetails;
use App\Domain\Messaging\ChangeNotices\UntoldChanges;
use App\Domain\Messaging\EventGate;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Domain\Messaging\Interfaces\GuestInvitingInterface;
use App\Domain\Messaging\Interfaces\ReminderTextsInterface;
use App\Domain\Messaging\Interfaces\ReminderWhatsAppInterface;
use App\Domain\Messaging\MessagesStop;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppChangeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppInvitationTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\DeliveryNotSentReason;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\GuestReply;
use App\Enum\InboundChannel;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationHold;
use App\Enum\UsageKind;
use App\Enum\WhatsAppCategory;
use App\Http\Exception\ApiException;
use App\Locale\GuestLanguage;
use App\Locale\VisibleText;
use App\Repository\EventRepository;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use App\Repository\InboundMessageRepository;
use Closure;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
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
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Send on a host's message to guests (sc-3942): the message, its deliveries and its audit entry commit together, and the worker sends the queued ones. */
final readonly class GuestMessageSender
{
    public const string SENT = 'guest_message.sent';

    public const string COUNTDOWN = 'PT10S';

    /** Until a page shows its countdown, a message in its ten seconds waits this long from the press: the ten seconds and ten more for a slow answer (sc-134137). */
    public const string COUNTDOWN_UNSHOWN = 'PT20S';

    /** A message goes this long after the countdown the host sees ends, so a Cancel pressed in its last second is still on its way when it reaches Soirely: a slow network or a busy phone was losing it (sc-134137, qa6's #158342). */
    public const string CANCEL_ON_ITS_WAY = 'PT3S';

    public const int LATER_AHEAD_MINUTES = 5;

    public const string LATER_AHEAD = 'PT' . self::LATER_AHEAD_MINUTES . 'M';

    public function __construct(
        private BeforeYouComeNoticeInterface $beforeYouComeNotice,
        private GuestReach $guestReach,
        private InboundMessageRepository $inboundMessageRepository,
        private GuestMessageRepository $guestMessageRepository,
        private EventRepository $eventRepository,
        private NotificationScheduler $notificationScheduler,
        private GuestRepository $guestRepository,
        private GuestMessageNotice $guestMessageNotice,
        private UsageMeter $usageMeter,
        private UnitPricer $unitPricer,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private WhatsAppChangeTemplate $whatsAppChangeTemplate,
        private ChangeNoticeWording $changeNoticeWording,
        private WhatsAppInvitationTemplate $whatsAppInvitationTemplate,
        private Connection $connection,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
        private BillingReadOnlyInterface $billingReadOnly,
        private GuestInvitingInterface $guestInvitations,
        private MessagesStop $messagesStop,
        private ReminderTextsInterface $reminderTexts,
        private ReminderWhatsAppInterface $reminderWhatsApp,
        private GuestMessageAttempts $guestMessageAttempts,
    ) {
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     * @param bool                                         $again       an invitation that goes to its guests already invited too (sc-3971)
     * @param list<string>                                 $atOnce      the guests whose texts go whatever the hour (sc-4330)
     * @param array<string, list<ChangeLine>>              $changeLines
     */
    public function check(Event $event, string $choice, array $guestIds, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email], GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false, array $atOnce = [], array $changeLines = []): GuestMessagePlan
    {
        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event, $kind);
        [$choice, $guestIds, $conversation, $violations] = $this->audience($event, $choice, $guestIds, GuestMessageKind::Message !== $kind ? null : $follows, $conditions);
        $violations = [...$violations, ...$this->invitationViolations($kind, $channels, GuestMessage::NOW)];

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $approvals = $this->invitationApprovals($event, $kind, ...$channels);
        $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels, kind: $kind, again: $again, approvals: $approvals, atOnce: $atOnce, changeLines: $changeLines, followUp: null !== $conversation);
        $this->assertReachable($plan, $kind);

        if ([] === $channels || Iter\contains($channels, GuestChannel::Texts)) {
            return $plan;
        }

        $texts = Vec\values(Vec\filter($this->guestReach->texts($event, $plan->deliveries), static fn (PlannedDelivery $text): bool => $text->isQueued()));
        $unpriced = $this->unitPricer->gaps(...Vec\map($texts, static fn (PlannedDelivery $text): MeteredUse => SmsMeteredUse::of($text->address, 1) ?? new MeteredUse(UsageKind::Email)));

        return $plan->withTextable(Vec\map(
            Vec\values(Vec\filter_with_key($texts, static fn (int $place): bool => !isset($unpriced[$place]))),
            static fn (PlannedDelivery $text): string => $text->recipientId->toRfc4122(),
        ));
    }

    /** Send now's check on a Scheduled message: its own audience and ticks, worked out as they stand now. */
    public function checkOn(Event $event, GuestMessage $message): GuestMessagePlan
    {
        [$choice, $guestIds, $conditions] = $this->audienceOf($message->getAudience(), $message->getChosenGuestIds(), $message->getConditions() ?? [], $message->getFollows());

        $channels = Vec\filter_nulls(Vec\map($message->getChannels(), GuestChannel::tryFrom(...)));
        $approvals = $this->invitationApprovals($event, $message->getKind(), ...$channels);

        return $this->plan($event, $choice, $guestIds, $conditions, $channels, kind: $message->getKind(), again: $message->isAgain(), approvals: $approvals, followUp: null !== $message->getFollows());
    }

    /**
     * The check of a recovery send (sc-3966): the notice of a message already sent, to these guests on these channels, as it would go now.
     *
     * @param non-empty-list<string> $guestIds
     * @param list<GuestChannel>     $channels
     * @param array<string, int>     $rates
     */
    public function recoveryCheck(GuestMessage|Event $message, array $guestIds, array $channels, array $rates = []): GuestMessagePlan
    {
        $before = $message instanceof Event;
        $event = $message instanceof Event ? $message : $message->getEvent();
        $this->assertCanRecover($event, $before);
        $kind = $message instanceof GuestMessage ? $message->getKind() : GuestMessageKind::Message;
        $approvals = $this->invitationApprovals($event, $kind, ...$channels);

        $sentMessage = $message instanceof GuestMessage ? $message : null;

        return $this->plan($event, GuestMessage::CHOSEN, $guestIds, [], $channels, kind: $kind, again: true, rates: $rates, approvals: $approvals, before: $before, atOnce: $this->atOnceOf($event, $kind, $sentMessage?->getChangeDetails()), sentMessage: $sentMessage);
    }

    /**
     * Try SMS instead, Send to {name} again and Resend to the {n} not reached (sc-3966): the message is already on their pages, so only its notice goes again. Each delivery is a row of its own, so the meter reserves and settles it under its own key; its round, above the first send's 0, tells it apart from the message's first sends. Who it goes to is read under the message's lock, so two presses at once send once.
     *
     * @param Closure(): non-empty-list<string> $guestIds who may be sent to now, refusing with a 409 when nobody is left
     * @param list<GuestChannel>                $channels
     * @param array<string, int>                $rates
     */
    public function recover(GuestMessage|Event $message, User $by, Closure $guestIds, array $channels, array $rates = []): GuestMessageSent
    {
        $before = $message instanceof Event;
        $event = $message instanceof Event ? $message : $message->getEvent();
        $this->messagesStop->require($event->getOrganisation());
        $kind = $message instanceof GuestMessage ? $message->getKind() : GuestMessageKind::Message;
        $approvals = $this->invitationApprovals($event, $kind, ...$channels);

        return $this->connection->transactional(function () use ($message, $by, $guestIds, $channels, $rates, $event, $kind, $approvals, $before): GuestMessageSent {
            $id = $message->getId();
            $this->connection->executeStatement($before ? 'SELECT id FROM events WHERE id = :id FOR UPDATE' : 'SELECT id FROM guest_messages WHERE id = :id FOR UPDATE', ['id' => $id->toRfc4122()]);
            if ($before) {
                $this->entityManager->refresh($event);
            }
            $to = $guestIds();
            $this->assertCanRecover($event, $before);
            $sentMessage = $message instanceof GuestMessage ? $message : null;
            $plan = $this->plan($event, GuestMessage::CHOSEN, $to, [], $channels, kind: $kind, again: true, rates: $rates, approvals: $approvals, before: $before, atOnce: $this->atOnceOf($event, $kind, $sentMessage?->getChangeDetails()), sentMessage: $sentMessage);
            $type = $before ? BeforeYouComeNoticeInterface::TYPE : GuestMessageNotice::NAME;
            $source = $before ? $id->toRfc4122() . ':' . BeforeYouComeNoticeInterface::RECOVERY : $id->toRfc4122();
            $payload = $before ? ['kind' => BeforeYouComeNoticeInterface::RECOVERY, 'eventId' => $id->toRfc4122()] : ['message' => $id->toRfc4122()];
            $round = 1 + Type\int()->coerce($this->connection->fetchOne('SELECT COALESCE(MAX(round), 0) FROM notification_deliveries WHERE type = :type AND source_id = :id', ['type' => $type, 'id' => $source]));
            $audience = GuestAudienceResolver::audience($event->getId(), GuestMessage::CHOSEN, $to, []);
            $this->notificationScheduler->scheduleFannedOut($type, $source, $audience, [...$payload, ...SmsMeteredUse::payload($rates)], $event, $plan->emails(), $plan->texts(), $plan->whatsApp(), $round);
            $this->audit($event, $id, $plan, $by->getId()->toRfc4122(), $by->getName());
            $this->entityManager->flush();

            return new GuestMessageSent(
                $id,
                self::perChannel($plan, $plan->toldByEmail(), $plan->toldByTexts(), $plan->toldByWhatsApp()),
                self::perChannel($plan, Iter\count($plan->cantBeTold()), Iter\count($plan->cantBeToldByTexts()), Iter\count($plan->cantBeToldByWhatsApp())),
                held: ['sms' => $plan->textsHeld(), 'whatsapp' => $plan->whatsAppHeld(), 'guests' => $plan->guestsHeld()],
            );
        });
    }

    /** How many guests a message in its ten seconds goes to on their page, as its check counted them: its own audience, or a follow-up's conversation, worked out now. */
    public function people(GuestMessage $message): int
    {
        $event = $message->getEvent();
        [$choice, $guestIds, $conditions] = $this->audienceOf($message->getAudience(), $message->getChosenGuestIds(), $message->getConditions() ?? [], $message->getFollows());

        return Iter\count($this->guestReach->plan($event, GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions)));
    }

    /** @return array{withDate: array<string, WhatsAppCategory>, noDate: array<string, WhatsAppCategory>}|null */
    public function dueInvitationApprovals(string $messageId): ?array
    {
        $due = $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1 FROM guest_messages
                WHERE id = :id AND kind = :kind AND went_at IS NULL AND outcome IS NULL
                    AND (jsonb_exists(channels::jsonb, 'whatsapp') OR jsonb_exists(dropped_channels::jsonb, 'whatsapp'))
                SQL,
            ['id' => $messageId, 'kind' => GuestMessageKind::Invitation->value],
        );

        return false === $due ? null : [
            'withDate' => $this->whatsAppInvitationTemplate->categories(false),
            'noDate' => $this->whatsAppInvitationTemplate->categories(true),
        ];
    }

    /** @param array{withDate: array<string, WhatsAppCategory>, noDate: array<string, WhatsAppCategory>}|null $approvals */
    public function release(string $messageId, DateTimeImmutable $now, ?array $approvals): void
    {
        $row = $this->connection->fetchAssociative(
            'SELECT event_id, audience, chosen_guest_ids, conditions, channels, dropped_channels, checked_rates, follows_id, created_by_id, created_by_name, kind, again, reminders_by_sms, reminders_by_whatsapp FROM guest_messages WHERE id = :id AND went_at IS NULL AND outcome IS NULL FOR UPDATE',
            ['id' => $messageId],
        );

        if (false === $row) {
            return;
        }

        $event = $this->eventRepository->find(Type\string()->coerce($row['event_id'])) ?? throw new LogicException('A due guest message has no event.');
        $this->entityManager->refresh($event);
        $follows = Type\nullable(Type\string())->coerce($row['follows_id']);
        [$choice, $guestIds, $conditions] = $this->audienceOf(
            Type\string()->coerce($row['audience']),
            Json\typed(Type\string()->coerce($row['chosen_guest_ids']), Type\vec(Type\string())),
            Json\typed(Type\nullable(Type\string())->coerce($row['conditions']) ?? '[]', Type\vec(Type\shape(['type' => Type\string(), 'groupId' => Type\optional(Type\nullable(Type\string()))]))),
            null === $follows ? null : $this->guestMessageRepository->findOneOn($event, $follows),
        );
        $channels = Vec\filter_nulls(Vec\map(Json\typed(Type\string()->coerce($row['channels']), Type\vec(Type\string())), GuestChannel::tryFrom(...)));
        $dropped = Vec\filter_nulls(Vec\map(Json\typed(Type\string()->coerce($row['dropped_channels']), Type\vec(Type\string())), GuestChannel::tryFrom(...)));
        $rates = Json\typed(Type\string()->coerce($row['checked_rates']), Type\dict(Type\string(), Type\int()));
        // A Send now's Send without leaves out channels a Scheduled message was written with.
        $channels = Vec\values(Vec\filter($channels, static fn (GuestChannel $channel): bool => !Iter\contains($dropped, $channel)));
        $plan = $this->planOf($event, $choice, $guestIds, $conditions, $channels, $dropped, GuestMessageKind::from(Type\string()->coerce($row['kind'])), Type\bool()->coerce($row['again']), $rates, $approvals[null === $event->getReplyBy() ? 'noDate' : 'withDate'] ?? null);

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
        $scheduled = $this->notificationScheduler->scheduleFannedOut(GuestMessageNotice::NAME, $messageId, $audience, ['message' => $id->toRfc4122(), ...SmsMeteredUse::payload($rates)], $event, $plan->emails(), $plan->texts(), $plan->whatsApp());
        $this->connection->executeStatement(
            'UPDATE guest_messages SET scheduled_notification_id = :scheduled, went_at = :now, went_check = :check, went_to = :to, event_days = :days WHERE id = :id',
            ['scheduled' => $scheduled->toRfc4122(), 'now' => $now, 'check' => Json\encode(self::checkOf($plan)), 'to' => self::wentTo($plan), 'days' => self::eventDays($event), 'id' => $messageId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
        $by = Type\nullable(Type\string())->coerce($row['created_by_id']);
        $this->audit($event, $id, $plan, $by, Type\string()->coerce($row['created_by_name']));

        if (null !== $by && Type\bool()->coerce($row['reminders_by_sms'])) {
            $this->reminderTexts->textsTickedBy($event, Uuid::fromString($by), Type\string()->coerce($row['created_by_name']));
        }

        if (null !== $by && Type\bool()->coerce($row['reminders_by_whatsapp'])) {
            $this->reminderWhatsApp->whatsAppTickedBy($event, Uuid::fromString($by), Type\string()->coerce($row['created_by_name']));
        }
    }

    public function stopped(string $messageId, string $outcome, DateTimeImmutable $now): void
    {
        $this->connection->executeStatement(
            'UPDATE guest_messages SET outcome = :outcome, outcome_at = :now WHERE id = :id AND went_at IS NULL AND outcome IS NULL',
            ['outcome' => $outcome, 'now' => $now, 'id' => $messageId],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Until a page shows its countdown, it goes twenty seconds after the press, which the host's page says on Soirely's clock. A press said to be later than now is now, and one more than ten seconds back is ten seconds back, so a wrong clock never takes the host's own ten seconds (sc-134137). */
    public static function unshownUntil(DateTimeImmutable $now, ?DateTimeImmutable $pressedAt): DateTimeImmutable
    {
        $earliest = $now->sub(new DateInterval(self::COUNTDOWN));
        $pressed = match (true) {
            null === $pressedAt, $pressedAt > $now => $now,
            $pressedAt < $earliest => $earliest,
            default => $pressedAt,
        };

        return $pressed->add(new DateInterval(self::COUNTDOWN_UNSHOWN));
    }

    /** When a message goes, from when its countdown ends on the host's screen. */
    public static function goesAfter(DateTimeImmutable $countdownEnds): DateTimeImmutable
    {
        return $countdownEnds->add(new DateInterval(self::CANCEL_ON_ITS_WAY));
    }

    /** When its countdown ends on the host's screen, from when the message goes: what the pages are told as `sendsAt`. */
    public static function countdownEnds(DateTimeImmutable $goes): DateTimeImmutable
    {
        return $goes->sub(new DateInterval(self::CANCEL_ON_ITS_WAY));
    }

    /** Rounded up, because due_at keeps whole seconds: cut down, it would take up to a second of the host's ten, and a Cancel in the last one would come too late (sc-134137). */
    public static function shownUntil(DateTimeImmutable $now): DateTimeImmutable
    {
        $until = $now->add(new DateInterval(self::COUNTDOWN));
        $second = $until->setTime((int) $until->format('G'), (int) $until->format('i'), (int) $until->format('s'));

        return $second < $until ? $second->modify('+1 second') : $second;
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

    /** What {date} reads on the guests' pages from now on, whatever becomes of the event's dates (sc-220073). */
    private static function eventDays(Event $event): string
    {
        $told = ToldDetails::of($event);

        return Json\encode(['firstDay' => $told->firstDay, 'lastDay' => $told->lastDay, 'timeZone' => $event->getTimeZone()]);
    }

    private static function wentTo(GuestMessagePlan $plan): string
    {
        return Json\encode(Vec\map($plan->deliveries, static fn (PlannedDelivery $delivery): string => $delivery->recipientId->toRfc4122()));
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions     its own copy, kept on the message and resolved again by nothing after it goes
     * @param list<GuestChannel>                           $channels       what the host ticked; none is allowed and tells nobody, the message is on their pages all the same
     * @param ?string                                      $idempotencyKey the sender's Idempotency-Key: a send that already reached Soirely with it answers as that send, and nothing goes twice
     * @param string                                       $goes           now, at the end of the ten seconds, or at $at (sc-3963)
     * @param list<GuestChannel>                           $dropped        paid channels a Send without took off $channels: their people are told on no other instead (sc-114844)
     * @param GuestMessageKind                             $kind           an invitation's $message is the hosts' optional note, and it has no subject (sc-3971)
     * @param bool                                         $again          an invitation that goes to its guests already invited too
     * @param ?DateTimeImmutable                           $pressedAt      when the host pressed Send, on Soirely's clock as their page reads it: a countdown no page shows goes twenty seconds after it (sc-134137)
     * @param array<string, int>                           $rates          credits per segment the check showed, by country: what its texts are held at, unless it goes later (sc-148721)
     * @param ?array<string, mixed>                        $changeDetails  a change's lines for each guest it goes to (sc-4330)
     */
    public function send(Event $event, User $by, string $choice, array $guestIds, ?string $subject, string $message, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email], ?string $idempotencyKey = null, string $goes = GuestMessage::NOW, ?DateTimeImmutable $at = null, array $dropped = [], GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false, ?DateTimeImmutable $pressedAt = null, array $rates = [], ?array $changeDetails = null, bool $expectsWhatsAppSession = false, bool $remindersBySms = false, bool $remindersByWhatsApp = false): GuestMessageSent
    {
        $invitation = GuestMessageKind::Invitation === $kind;
        $remindersBySms = $invitation && $remindersBySms;
        $remindersByWhatsApp = $invitation && $remindersByWhatsApp;
        $prepared = $invitation || GuestMessageKind::Change === $kind;
        $subject = $prepared ? null : $subject;
        $follows = $prepared ? null : $follows;
        $fingerprint = \hash('sha256', Json\encode([$choice, $guestIds, $subject, $message, $follows, $conditions, Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value), ...GuestMessage::NOW === $goes ? [] : [$goes, $at?->format(\DATE_ATOM)], ...[] === $dropped ? [] : [Vec\map($dropped, static fn (GuestChannel $channel): string => $channel->value)], ...$invitation ? [$kind->value, $again] : []]));
        $sent = null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint);

        if (null !== $sent) {
            return $sent;
        }

        $this->messagesStop->require($event->getOrganisation());
        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event, $kind);
        [$choice, $guestIds, $conversation, $violations] = $this->audience($event, $choice, $guestIds, $follows, $conditions);
        $subject = null === $subject ? null : Str\trim($subject);
        $subject = '' === $subject ? null : $subject;
        $message = Str\trim($message);

        $violations = [...$violations, ...$prepared ? [...$this->noteViolations($message), ...$this->invitationViolations($kind, $channels, $goes)] : $this->contentViolations($subject, $message)];

        if (GuestMessage::LATER === $goes) {
            $violations = [...$violations, ...$this->laterViolations($event, $at)];
        }

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        if ($expectsWhatsAppSession && GuestMessageKind::Answer === $kind && Iter\contains($channels, GuestChannel::WhatsApp)) {
            $guest = isset($guestIds[0]) ? $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestIds[0])) : null;
            if (null !== $guest && !$this->guestReach->answerSessionOpen($event, $guest)) {
                throw new ApiException(ErrorCode::WhatsAppWindowClosed, 'conversation.whatsapp_window_closed');
            }
        }

        $id = Uuid::v7();
        $rates = GuestMessage::LATER === $goes ? [] : $rates;
        $approvals = $this->invitationApprovals($event, $kind, ...$channels, ...$dropped);

        try {
            if (GuestMessage::NOW !== $goes) {
                return $this->insertDue($event, $by, $choice, $guestIds, $conditions, $channels, $dropped, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $goes, $at, $kind, $again, $pressedAt, $rates, $approvals, $remindersBySms, $remindersByWhatsApp);
            }

            return $this->insert($event, $by, $choice, $guestIds, $conditions, $channels, $dropped, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $kind, $again, $rates, $approvals, $changeDetails, $remindersBySms, $remindersByWhatsApp);
        } catch (UniqueConstraintViolationException $exception) {
            return (null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint)) ?? throw $exception;
        }
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     * @param list<GuestChannel>                           $dropped
     * @param array<string, int>                           $rates
     * @param array<string, WhatsAppCategory>|null         $approvals
     * @param ?array<string, mixed>                        $changeDetails
     */
    private function insert(Event $event, User $by, string $choice, array $guestIds, array $conditions, array $channels, array $dropped, ?string $subject, string $message, Uuid $id, ?GuestMessage $conversation, ?string $idempotencyKey, string $fingerprint, GuestMessageKind $kind, bool $again, array $rates, ?array $approvals, ?array $changeDetails, bool $remindersBySms, bool $remindersByWhatsApp): GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $choice, $guestIds, $conditions, $channels, $dropped, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $kind, $again, $rates, $approvals, $changeDetails, $remindersBySms, $remindersByWhatsApp): GuestMessageSent {
            if (null !== $idempotencyKey) {
                $this->guestMessageAttempts->requireOpen($event, $by, $idempotencyKey);
            }

            $changeLines = self::changeLines($changeDetails);
            $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels, $dropped, $kind, $again, $rates, $approvals, atOnce: GuestMessageKind::Change === $kind ? ChangeLine::atOnce($changeLines, $event, $this->clock->now()) : [], changeLines: $changeLines, followUp: null !== $conversation);
            $this->assertReachable($plan, $kind);
            $now = $this->clock->now();
            $audience = GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions);
            $scheduled = $this->notificationScheduler->scheduleFannedOut(GuestMessageNotice::NAME, $id->toRfc4122(), $audience, ['message' => $id->toRfc4122(), ...SmsMeteredUse::payload($rates)], $event, $plan->emails(), $plan->texts(), $plan->whatsApp());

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
                'created_at' => $now,
                'follows_id' => $conversation?->getId()->toRfc4122(),
                'idempotency_key' => $idempotencyKey,
                'request_fingerprint' => null === $idempotencyKey ? null : $fingerprint,
                'channels' => Json\encode(Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value)),
                'dropped_channels' => Json\encode(Vec\map($dropped, static fn (GuestChannel $channel): string => $channel->value)),
                'checked_rates' => Json\encode($rates),
                'went_at' => $now,
                'went_check' => Json\encode(self::checkOf($plan)),
                'went_to' => self::wentTo($plan),
                'event_days' => self::eventDays($event),
                'kind' => $kind->value,
                'again' => $again,
                'reminders_by_sms' => $remindersBySms,
                'reminders_by_whatsapp' => $remindersByWhatsApp,
                'change_details' => null === $changeDetails ? null : Json\encode($changeDetails),
                'change_audience_counts' => null === $changeDetails ? null : Json\encode(Dict\from_entries(Vec\map(UntoldChanges::items($changeLines), static fn (array $item): array => [$item['kind'], $item['guests']]))),
            ], ['created_at' => Types::DATETIME_IMMUTABLE, 'went_at' => Types::DATETIME_IMMUTABLE, 'again' => Types::BOOLEAN, 'reminders_by_sms' => Types::BOOLEAN, 'reminders_by_whatsapp' => Types::BOOLEAN]);

            $this->audit($event, $id, $plan, $by->getId()->toRfc4122(), $by->getName());

            if ($remindersBySms) {
                $this->reminderTexts->textsTickedBy($event, $by->getId(), $by->getName());
            }

            if ($remindersByWhatsApp) {
                $this->reminderWhatsApp->whatsAppTickedBy($event, $by->getId(), $by->getName());
            }
            $this->entityManager->flush();

            return new GuestMessageSent(
                $id,
                self::perChannel($plan, $plan->toldByEmail(), $plan->toldByTexts(), $plan->toldByWhatsApp()),
                self::perChannel($plan, Iter\count($plan->cantBeTold()), Iter\count($plan->cantBeToldByTexts()), Iter\count($plan->cantBeToldByWhatsApp())),
                held: ['sms' => $plan->textsHeld(), 'whatsapp' => $plan->whatsAppHeld(), 'guests' => $plan->guestsHeld()],
                sentAt: $now,
            );
        });
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     * @param list<GuestChannel>                           $dropped
     * @param array<string, int>                           $rates
     * @param array<string, WhatsAppCategory>|null         $approvals
     */
    private function insertDue(Event $event, User $by, string $choice, array $guestIds, array $conditions, array $channels, array $dropped, ?string $subject, string $message, Uuid $id, ?GuestMessage $conversation, ?string $idempotencyKey, string $fingerprint, string $goes, ?DateTimeImmutable $at, GuestMessageKind $kind, bool $again, ?DateTimeImmutable $pressedAt, array $rates, ?array $approvals, bool $remindersBySms, bool $remindersByWhatsApp): GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $choice, $guestIds, $conditions, $channels, $dropped, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint, $goes, $at, $kind, $again, $pressedAt, $rates, $approvals, $remindersBySms, $remindersByWhatsApp): GuestMessageSent {
            if (null !== $idempotencyKey) {
                $this->guestMessageAttempts->requireOpen($event, $by, $idempotencyKey);
            }

            $this->assertReachable($this->plan($event, $choice, $guestIds, $conditions, $channels, $dropped, $kind, $again, $rates, $approvals, followUp: null !== $conversation), $kind);
            $now = $this->clock->now();
            $dueAt = GuestMessage::LATER === $goes && null !== $at ? $at : self::unshownUntil($now, $pressedAt);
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
                'dropped_channels' => Json\encode(Vec\map($dropped, static fn (GuestChannel $channel): string => $channel->value)),
                'checked_rates' => Json\encode($rates),
                'goes' => $goes,
                'goes_at' => GuestMessage::LATER === $goes ? $dueAt : null,
                'kind' => $kind->value,
                'again' => $again,
                'reminders_by_sms' => $remindersBySms,
                'reminders_by_whatsapp' => $remindersByWhatsApp,
            ], ['created_at' => Types::DATETIME_IMMUTABLE, 'goes_at' => Types::DATETIME_IMMUTABLE, 'again' => Types::BOOLEAN, 'reminders_by_sms' => Types::BOOLEAN, 'reminders_by_whatsapp' => Types::BOOLEAN]);

            return new GuestMessageSent($id, [], [], $dueAt, sentAt: $now);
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
            ...GuestMessage::LATER === $goes ? [$this->violation('goes', 'validation.invitation_later')] : [],
        ];
    }

    /** A message still goes on their pages when nobody can be told, but an invitation would go nowhere: refused 422, naming each guest with why. */
    private function assertReachable(GuestMessagePlan $plan, GuestMessageKind $kind): void
    {
        if (GuestMessageKind::Invitation !== $kind || ([] !== $plan->channels && !$plan->reachesNobody())) {
            return;
        }

        $count = Iter\count($plan->deliveries);

        $why = $this->translator->trans('guest_message.invitation_unreachable', ['count' => $count]);

        throw new ApiException(ErrorCode::ValidationFailed, $why, [['propertyPath' => 'audience', 'message' => $why, 'code' => 'invitation_unreachable']], members: [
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
            'SELECT id, request_fingerprint, created_at FROM guest_messages WHERE event_id = :event AND created_by_id = :by AND idempotency_key = :key',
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
                       COUNT(*) FILTER (WHERE not_sent_reason IS NOT NULL) AS not_sent,
                       COUNT(*) FILTER (WHERE held = :credits AND status = 'pending') AS held
                FROM notification_deliveries
                WHERE type = :type AND source_id = :message AND channel IN (:email, :sms, :whatsapp)
                GROUP BY channel
                SQL,
            ['type' => GuestMessageNotice::NAME, 'message' => Type\string()->coerce($id), 'email' => NotificationChannel::Email->value, 'sms' => NotificationChannel::Sms->value, 'whatsapp' => NotificationChannel::WhatsApp->value, 'credits' => NotificationHold::Credits->value],
        );
        $queued = [];
        $notSent = [];
        $held = ['sms' => 0, 'whatsapp' => 0];

        foreach ($rows as $row) {
            $channel = Type\string()->coerce($row['channel']);
            $queued[$channel] = Type\int()->coerce($row['queued']);
            $notSent[$channel] = Type\int()->coerce($row['not_sent']);

            if (Iter\contains_key($held, $channel)) {
                $held[$channel] = Type\int()->coerce($row['held']);
            }
        }

        $guestsHeld = Type\int()->coerce($this->connection->fetchOne(
            'SELECT COUNT(DISTINCT recipient_id) FROM notification_deliveries WHERE type = :type AND source_id = :message AND held = :credits AND status = \'pending\'',
            ['type' => GuestMessageNotice::NAME, 'message' => Type\string()->coerce($id), 'credits' => NotificationHold::Credits->value],
        ));

        return new GuestMessageSent(Uuid::fromString(Type\string()->coerce($id)), $queued, $notSent, held: [...$held, 'guests' => $guestsHeld], sentAt: Type\instance_of(DateTimeImmutable::class)->coerce($this->connection->convertToPHPValue($kept['created_at'], Types::DATETIME_IMMUTABLE)));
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
     * @param list<GuestChannel>                           $dropped
     * @param array<string, int>                           $rates
     * @param array<string, WhatsAppCategory>|null         $approvals
     * @param list<string>                                 $atOnce
     * @param array<string, list<ChangeLine>>              $changeLines
     */
    private function plan(Event $event, string $choice, array $guestIds, array $conditions, array $channels, array $dropped = [], GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false, array $rates = [], ?array $approvals = null, bool $before = false, array $atOnce = [], ?GuestMessage $sentMessage = null, array $changeLines = [], bool $followUp = false): GuestMessagePlan
    {
        $plan = $this->planOf($event, $choice, $guestIds, $conditions, $channels, $dropped, $kind, $again, $rates, $approvals, $before, $atOnce, $sentMessage, $changeLines);

        if (null === $plan && $followUp) {
            throw new ApiException(
                ErrorCode::Conflict,
                'guest_message.no_follow_up_recipients',
                members: ['reason' => 'no_follow_up_recipients'],
            );
        }

        return $plan ?? throw ApiException::validation([match ($choice) {
            GuestMessage::ALL => $this->violation('audience', 'validation.guest_message_no_guests', code: 'no_guests'),
            GuestMessage::CONDITIONS => $this->violation('conditions', 'validation.guest_message_nobody_matches', code: 'nobody_matches'),
            default => $this->violation('guestIds', 'validation.guest_message_choose_guests'),
        }]);
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     * @param list<GuestChannel>                           $dropped     taken off $channels by a Send without: whoever WhatsApp would have told is still not texted (sc-114844)
     * @param array<string, int>                           $rates       credits per segment a check showed, by country (sc-148721)
     * @param array<string, WhatsAppCategory>|null         $approvals
     * @param list<string>                                 $atOnce
     * @param array<string, list<ChangeLine>>              $changeLines
     *
     * @return ?GuestMessagePlan null when it matches nobody
     */
    private function planOf(Event $event, string $choice, array $guestIds, array $conditions, array $channels, array $dropped = [], GuestMessageKind $kind = GuestMessageKind::Message, bool $again = false, array $rates = [], ?array $approvals = null, bool $before = false, array $atOnce = [], ?GuestMessage $sentMessage = null, array $changeLines = []): ?GuestMessagePlan
    {
        $reply = GuestMessageKind::Answer === $kind && isset($guestIds[0]) ? $this->inboundMessageRepository->latestQuestion($event, Uuid::fromString($guestIds[0])) : null;
        $replyAddress = null === $reply ? [] : [$guestIds[0] => $reply->getSender()];
        $replyChannel = $reply?->getChannel();
        $deliveries = $this->guestReach->plan($event, GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions), InboundChannel::Email === $replyChannel ? $replyAddress : []);

        if ([] === $deliveries) {
            return null;
        }

        $invitation = GuestMessageKind::Invitation === $kind;
        [$deliveries, $alreadyInvited, $choiceOffered] = $invitation ? $this->leftOut($event, $deliveries, $again) : [$deliveries, [], false];

        $texts = Iter\contains($channels, GuestChannel::Texts) ? $this->guestReach->texts($event, $deliveries, $atOnce, InboundChannel::Texts === $replyChannel ? $replyAddress : []) : [];
        $whatsAppDropped = Iter\contains($dropped, GuestChannel::WhatsApp);
        $whatsApp = Iter\contains($channels, GuestChannel::WhatsApp) || $whatsAppDropped
            ? $this->guestReach->whatsApp($event, $deliveries, $atOnce, InboundChannel::WhatsApp === $replyChannel ? $replyAddress : [], GuestMessageKind::Answer === $kind)
            : [];
        $change = GuestMessageKind::Change === $kind;
        $category = $change || GuestMessageKind::Answer === $kind
            ? static fn (): WhatsAppCategory => WhatsAppCategory::Utility
            : $this->categoryOf($deliveries, $invitation && [] !== $whatsApp ? ($approvals ?? []) : null);
        $whatsApp = $change ? $this->changeWhatsApp($event, $whatsApp, $sentMessage, $changeLines) : $whatsApp;
        $whatsApp = $this->withPrice($invitation ? self::usNumbersLeftOut($whatsApp, $category) : $whatsApp, $category);
        if ($change) {
            $whatsApp = Vec\filter($whatsApp, static fn (PlannedDelivery $delivery): bool => $delivery->isQueued());
        }
        [$texts, $instead] = $change
            ? self::changeTexts($texts, $whatsApp)
            : self::whatsAppInsteadOfTexts($texts, $whatsApp);
        $whatsApp = $whatsAppDropped ? [] : $whatsApp;
        $instead = $whatsAppDropped ? 0 : $instead;
        [$texts, $whatsApp, $forecast] = $this->priced($event, $texts, $whatsApp, $kind, $rates, $category, $before, $sentMessage, $changeLines);

        return new GuestMessagePlan($deliveries, $texts, $channels, $forecast->credits, $forecast->creditsAfter, $whatsApp, $instead, [], $alreadyInvited, $choiceOffered, $forecast->formulaRates, $forecast->heldCredits);
    }

    /**
     * @param list<PlannedDelivery>           $deliveries
     * @param array<string, list<ChangeLine>> $changeLines
     *
     * @return list<PlannedDelivery>
     */
    private function changeWhatsApp(
        Event $event,
        array $deliveries,
        ?GuestMessage $sentMessage,
        array $changeLines,
    ): array {
        $queued = Vec\filter($deliveries, static fn (PlannedDelivery $delivery): bool => $delivery->isQueued());
        $approved = [] === $queued ? [] : $this->whatsAppChangeTemplate->utilityCategories();
        if ([] === $approved) {
            return [];
        }

        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))
                ->coerce($this->guestRepository->findBy(['id' => Vec\map(
                    $queued,
                    static fn (PlannedDelivery $delivery): Uuid => $delivery->recipientId,
                )])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));

        $byNumber = [];
        foreach ($queued as $delivery) {
            $id = $delivery->recipientId->toRfc4122();
            $guest = $guests[$id] ?? null;
            if (null === $guest || null === $delivery->address || isset($byNumber[$delivery->address])) {
                continue;
            }

            $locale = GuestLanguage::forMessage($guest);
            $lines = $changeLines[$id] ?? (null === $sentMessage ? [] : ChangeLine::toldBy($sentMessage, $id));
            if (!isset($approved[$locale]) || [] === $lines) {
                continue;
            }

            $parameter = $this->changeNoticeWording->whatsAppParameter($event, $lines, $locale);
            if (Str\length($parameter) <= WhatsAppChangeTemplate::MAXIMUM_PARAMETER_LENGTH) {
                $byNumber[$delivery->address] = $delivery;
            }
        }

        return Vec\values($byNumber);
    }

    /**
     * @param list<PlannedDelivery> $texts
     * @param list<PlannedDelivery> $whatsApp
     *
     * @return array{list<PlannedDelivery>, int}
     */
    private static function changeTexts(array $texts, array $whatsApp): array
    {
        $numbers = Dict\flip(Vec\filter_nulls(Vec\map(
            $whatsApp,
            static fn (PlannedDelivery $delivery): ?string => $delivery->address,
        )));
        $remaining = [];
        $instead = [];
        foreach ($texts as $text) {
            if (null !== $text->address && isset($numbers[$text->address])) {
                if ($text->isQueued()) {
                    $instead[$text->address] = true;
                }
            } else {
                $remaining[] = $text;
            }
        }

        return [$remaining, Iter\count($instead)];
    }

    /**
     * @param ?array<string, mixed> $changeDetails a change's lines for each guest
     *
     * @return list<string> the guests a change goes to whatever the hour: a call-off, an End now, or inside 24 hours of the start
     */
    private function atOnceOf(Event $event, GuestMessageKind $kind, ?array $changeDetails): array
    {
        if (GuestMessageKind::Change !== $kind || null === $changeDetails) {
            return [];
        }

        return ChangeLine::atOnce(self::changeLines($changeDetails), $event, $this->clock->now());
    }

    /**
     * @param ?array<string, mixed> $details
     *
     * @return array<string, list<ChangeLine>>
     */
    private static function changeLines(?array $details): array
    {
        return Dict\map(
            Type\dict(Type\string(), Type\vec(Type\dict(Type\string(), Type\mixed())))->coerce($details ?? []),
            static fn (array $lines): array => Vec\map($lines, ChangeLine::fromArray(...)),
        );
    }

    /**
     * @param non-empty-list<PlannedDelivery> $deliveries
     *
     * @return array{non-empty-list<PlannedDelivery>, list<array<string, ?string>>, bool} those already invited are left out unless Send again, and never when that would leave nobody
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

    public function invitationWhatsAppReaches(Event $event, Guest $guest): bool
    {
        $deliveries = $this->guestReach->deliveries($event->getOrganisation()->getId(), [$guest->getId()]);
        $whatsApp = self::usNumbersLeftOut($this->guestReach->whatsApp($event, $deliveries), $this->categoryOf($deliveries, $this->whatsAppInvitationTemplate->categories(null === $event->getReplyBy())));

        return [] !== $whatsApp && $whatsApp[0]->isQueued();
    }

    /** @return array<string, WhatsAppCategory>|null */
    private function invitationApprovals(Event $event, GuestMessageKind $kind, GuestChannel ...$channels): ?array
    {
        return GuestMessageKind::Invitation === $kind && Iter\contains($channels, GuestChannel::WhatsApp)
            ? $this->whatsAppInvitationTemplate->categories(null === $event->getReplyBy())
            : null;
    }

    /**
     * @param list<PlannedDelivery>                $deliveries
     * @param array<string, WhatsAppCategory>|null $approved
     *
     * @return Closure(PlannedDelivery): ?WhatsAppCategory
     */
    private function categoryOf(array $deliveries, ?array $approved): Closure
    {
        if (null === $approved) {
            return fn (): WhatsAppCategory => $this->whatsAppNoticeTemplate->category;
        }

        if ([] === $approved) {
            return static fn (): ?WhatsAppCategory => null;
        }

        $languages = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($deliveries, static fn (PlannedDelivery $delivery): Uuid => $delivery->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), GuestLanguage::forMessage($guest)],
        ));

        return static fn (PlannedDelivery $message): ?WhatsAppCategory => $approved[$languages[$message->recipientId->toRfc4122()] ?? 'en'] ?? null;
    }

    /**
     * @param list<PlannedDelivery>                       $whatsApp
     * @param Closure(PlannedDelivery): ?WhatsAppCategory $category
     *
     * @return list<PlannedDelivery>
     */
    private static function usNumbersLeftOut(array $whatsApp, Closure $category): array
    {
        return Vec\map($whatsApp, static fn (PlannedDelivery $message): PlannedDelivery => $message->isQueued() && WhatsAppInvitationTemplate::excludesUsNumber($category($message), $message->address)
            ? new PlannedDelivery($message->recipientId, $message->name, $message->address, DeliveryNotSentReason::UsNumber)
            : $message);
    }

    /**
     * Before a guest's text gives way to their WhatsApp message: one with no price tells nobody, so the text still goes (sc-149052).
     *
     * @param list<PlannedDelivery>                       $whatsApp
     * @param Closure(PlannedDelivery): ?WhatsAppCategory $category
     *
     * @return list<PlannedDelivery>
     */
    private function withPrice(array $whatsApp, Closure $category): array
    {
        $uses = Vec\map($whatsApp, static fn (PlannedDelivery $message): MeteredUse => ($message->isQueued() ? WhatsAppMeteredUse::of($message->address, $category($message) ?? WhatsAppCategory::Marketing) : null) ?? new MeteredUse(UsageKind::Email));
        $gaps = $this->unitPricer->gaps(...$uses);

        return Vec\map_with_key($whatsApp, static fn (int $place, PlannedDelivery $message): PlannedDelivery => isset($gaps[$place]) ? $message->withoutPrice($gaps[$place]) : $message);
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
     * Each queued text and WhatsApp message is priced as its guest will get it, in one pass in the order the guests were added to the event, a guest's text before their WhatsApp message, against what the credits cover (sc-3946, sc-110578, sc-3932): the ones they cannot cover are held, never dropped, and the send is not refused.
     *
     * @param list<PlannedDelivery>                       $texts
     * @param list<PlannedDelivery>                       $whatsApp
     * @param array<string, int>                          $rates       credits per segment a check showed, by country
     * @param Closure(PlannedDelivery): ?WhatsAppCategory $category
     * @param array<string, list<ChangeLine>>             $changeLines
     *
     * @return array{list<PlannedDelivery>, list<PlannedDelivery>, UsageForecast} the texts, the WhatsApp messages, and what the ones that go take
     */
    private function priced(Event $event, array $texts, array $whatsApp, GuestMessageKind $kind, array $rates, Closure $category, bool $before, ?GuestMessage $sentMessage, array $changeLines): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($texts, static fn (PlannedDelivery $text): Uuid => $text->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $priced = [];

        foreach ($texts as $index => $text) {
            $guest = $guests[$text->recipientId->toRfc4122()] ?? null;
            if (!$text->isQueued() || null === $guest) {
                continue;
            }
            $locale = GuestLanguage::forMessage($guest);
            $preview = $before ? $this->beforeYouComeNotice->smsPreview($event, $guest, $locale) : $this->guestMessageNotice->smsPreview($event, $guest, $locale, $kind, $sentMessage, $changeLines[$text->recipientId->toRfc4122()] ?? null, $text->address);
            $use = null === $preview ? null : SmsMeteredUse::of($text->address, $preview->count->parts, checkedRates: $rates);

            if (null !== $use) {
                $priced[] = ['order' => $text->recipientId->toRfc4122() . '/0', 'use' => $use, 'at' => ['sms', $index]];
            }
        }

        foreach ($whatsApp as $index => $message) {
            $use = $message->isQueued() ? WhatsAppMeteredUse::of($message->address, $category($message) ?? WhatsAppCategory::Marketing) : null;

            if (null !== $use) {
                $priced[] = ['order' => $message->recipientId->toRfc4122() . '/1', 'use' => $use, 'at' => ['whatsapp', $index]];
            }
        }

        // A guest's id is time-ordered (v7), so it sorts guests in the order they were added, as the audience lists them.
        $priced = Vec\sort_by($priced, static fn (array $one): string => $one['order']);
        $uses = Vec\map($priced, static fn (array $one): MeteredUse => $one['use']);
        $at = Vec\map($priced, static fn (array $one): array => $one['at']);

        $forecast = $this->usageMeter->forecast($event->getOrganisation()->getId(), $uses);

        foreach ($at as $position => [$channel, $index]) {
            if (isset($forecast->unpriced[$position])) {
                if ('sms' === $channel) {
                    $texts[$index] = $texts[$index]->withoutPrice($forecast->unpriced[$position]);
                } else {
                    $whatsApp[$index] = $whatsApp[$index]->withoutPrice($forecast->unpriced[$position]);
                }

                continue;
            }

            if ($forecast->covered[$position]) {
                continue;
            }

            if ('sms' === $channel) {
                $texts[$index] = $texts[$index]->heldForCredits();
            } else {
                $whatsApp[$index] = $whatsApp[$index]->heldForCredits();
            }
        }

        return [$texts, $whatsApp, $forecast];
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     *
     * @return array{string, list<string>, list<array{type: string, groupId?: ?string}>} its own audience, or the conversation of the message it follows
     */
    private function audienceOf(string $choice, array $guestIds, array $conditions, ?GuestMessage $first): array
    {
        return null === $first ? [$choice, $guestIds, $conditions] : [GuestMessage::CHOSEN, $this->recipientsOf($first), []];
    }

    /** @return list<string> a follow-up goes to whom the conversation's first message went, not to its audience worked out again */
    public function recipientsOf(GuestMessage $first): array
    {
        $wentTo = $first->getWentTo();

        if (null !== $wentTo) {
            return $wentTo;
        }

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

    private function assertCanRecover(Event $event, bool $before): void
    {
        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event);
        if ($before && (!$event->sendsBeforeYouCome() || $this->clock->now() >= $event->getStartsAt())) {
            throw ApiException::conflict('guest_message.not_resendable');
        }
    }

    /** An invitation goes only while the event's phase allows invite (sc-3788). */
    public function assertCanSend(Event $event, GuestMessageKind $kind = GuestMessageKind::Message): void
    {
        if (GuestMessageKind::Invitation === $kind) {
            $this->guestInvitations->assertInvitable($event);
        }

        $now = $this->clock->now();
        $key = EventGate::hostMessagesClosed($event, $now);

        if (null !== $key) {
            throw new ApiException(ErrorCode::EventStateInvalid, $this->translator->trans($key), members: ['phase' => EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)->value]);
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
