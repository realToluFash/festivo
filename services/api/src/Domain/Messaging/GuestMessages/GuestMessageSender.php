<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Audit\Auditor;
use App\Domain\Billing\Interfaces\BillingReadOnlyInterface;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\EventGate;
use App\Domain\Messaging\Model\PlannedDelivery;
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
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Http\Exception\ApiException;
use App\Locale\GuestLanguage;
use App\Locale\VisibleText;
use App\Repository\GuestMessageRepository;
use App\Repository\GuestRepository;
use DateInterval;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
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

    public function __construct(
        private GuestReach $guestReach,
        private GuestMessageRepository $guestMessageRepository,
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
    ) {
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     */
    public function check(Event $event, string $choice, array $guestIds, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email]): GuestMessagePlan
    {
        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event);
        [$choice, $guestIds, , $violations] = $this->audience($event, $choice, $guestIds, $follows, $conditions);

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels);

        if ([] === $channels || Iter\contains($channels, GuestChannel::Texts)) {
            return $plan;
        }

        return $plan->withTextable(Vec\map(
            Vec\filter($this->guestReach->texts($event, $plan->deliveries), static fn (PlannedDelivery $text): bool => $text->isQueued()),
            static fn (PlannedDelivery $text): string => $text->recipientId->toRfc4122(),
        ));
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions     its own copy, kept on the message and resolved again by nothing after it goes
     * @param list<GuestChannel>                           $channels       what the host ticked; none is allowed and tells nobody, the message is on their pages all the same
     * @param ?string                                      $idempotencyKey the sender's Idempotency-Key: a send that already reached Soirely with it answers as that send, and nothing goes twice
     */
    public function send(Event $event, User $by, string $choice, array $guestIds, ?string $subject, string $message, ?string $follows = null, array $conditions = [], array $channels = [GuestChannel::Email], ?string $idempotencyKey = null): GuestMessageSent
    {
        $fingerprint = \hash('sha256', Json\encode([$choice, $guestIds, $subject, $message, $follows, $conditions, Vec\map($channels, static fn (GuestChannel $channel): string => $channel->value)]));
        $sent = null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint);

        if (null !== $sent) {
            return $sent;
        }

        $this->billingReadOnly->requireNewWorkOn($event);
        $this->assertCanSend($event);
        [$choice, $guestIds, $conversation, $violations] = $this->audience($event, $choice, $guestIds, $follows, $conditions);
        $subject = null === $subject ? null : Str\trim($subject);
        $subject = '' === $subject ? null : $subject;
        $message = Str\trim($message);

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

        if ([] !== $violations) {
            throw ApiException::validation($violations);
        }

        $id = Uuid::v7();

        try {
            return $this->insert($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint);
        } catch (UniqueConstraintViolationException $exception) {
            return (null === $idempotencyKey ? null : $this->sentWith($event, $by, $idempotencyKey, $fingerprint)) ?? throw $exception;
        }
    }

    /**
     * @param list<string>                                 $guestIds
     * @param list<array{type: string, groupId?: ?string}> $conditions
     * @param list<GuestChannel>                           $channels
     */
    private function insert(Event $event, User $by, string $choice, array $guestIds, array $conditions, array $channels, ?string $subject, string $message, Uuid $id, ?GuestMessage $conversation, ?string $idempotencyKey, string $fingerprint): GuestMessageSent
    {
        return $this->connection->transactional(function () use ($event, $by, $choice, $guestIds, $conditions, $channels, $subject, $message, $id, $conversation, $idempotencyKey, $fingerprint): GuestMessageSent {
            $plan = $this->plan($event, $choice, $guestIds, $conditions, $channels);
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
            ], ['created_at' => Types::DATETIME_IMMUTABLE]);

            $this->auditor->record(self::SENT, 'Event', $event->getId(), Actor::User, $by->getId(), $by->getName(), [
                'message' => [null, $id->toRfc4122()],
                'email' => [null, $plan->toldByEmail()],
                'sms' => [null, $plan->toldByTexts()],
                'whatsapp' => [null, $plan->toldByWhatsApp()],
                'notSent' => [null, Iter\count($plan->cantBeTold()) + Iter\count($plan->cantBeToldByTexts()) + Iter\count($plan->cantBeToldByWhatsApp())],
            ]);
            $this->entityManager->flush();

            return new GuestMessageSent(
                $id,
                self::perChannel($plan, $plan->toldByEmail(), $plan->toldByTexts(), $plan->toldByWhatsApp()),
                self::perChannel($plan, Iter\count($plan->cantBeTold()), Iter\count($plan->cantBeToldByTexts()), Iter\count($plan->cantBeToldByWhatsApp())),
            );
        });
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
    private function plan(Event $event, string $choice, array $guestIds, array $conditions, array $channels): GuestMessagePlan
    {
        $deliveries = $this->guestReach->plan($event, GuestAudienceResolver::audience($event->getId(), $choice, $guestIds, $conditions));

        if ([] === $deliveries) {
            throw ApiException::validation([match ($choice) {
                GuestMessage::ALL => $this->violation('audience', 'validation.guest_message_no_guests', code: 'no_guests'),
                GuestMessage::CONDITIONS => $this->violation('conditions', 'validation.guest_message_nobody_matches', code: 'nobody_matches'),
                default => $this->violation('guestIds', 'validation.guest_message_choose_guests'),
            }]);
        }

        $texts = Iter\contains($channels, GuestChannel::Texts) ? $this->guestReach->texts($event, $deliveries) : [];
        $whatsApp = Iter\contains($channels, GuestChannel::WhatsApp) ? $this->guestReach->whatsApp($event, $deliveries) : [];
        [$texts, $instead] = self::whatsAppInsteadOfTexts($texts, $whatsApp);
        [$texts, $whatsApp, $credits, $after] = $this->priced($event, $texts, $whatsApp);

        return new GuestMessagePlan($deliveries, $texts, $channels, $credits, $after, $whatsApp, $instead);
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
    private function priced(Event $event, array $texts, array $whatsApp): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($texts, static fn (PlannedDelivery $text): Uuid => $text->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $uses = [];
        $at = [];

        foreach ($texts as $index => $text) {
            $guest = $guests[$text->recipientId->toRfc4122()] ?? null;
            $preview = !$text->isQueued() || null === $guest ? null : $this->guestMessageNotice->smsPreview($event, $guest, GuestLanguage::forMessage($guest));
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

    /** A Draft can't send yet, and a finished event only for 30 days after it ended; a paused one can, so the host can say why. */
    private function assertCanSend(Event $event): void
    {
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
    private function violation(string $path, string $key, ?int $count = null, string $code = 'validation_failed'): array
    {
        return [
            'propertyPath' => $path,
            'message' => $this->translator->trans($key, null === $count ? [] : ['count' => $count]),
            'code' => $code,
        ];
    }
}
