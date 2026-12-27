<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\EmailAddressHash;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Domain\Messaging\Sms\SmsQuietHours;
use App\Domain\Messaging\Sms\SmsRecipientZoneResolver;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Domain\Messaging\WhatsApp\WhatsAppReminderTemplate;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\DeliveryNotSentReason;
use App\Enum\EventPhase;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\InboundChannel;
use App\Enum\MailProviderReport;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Locale\GuestLanguage;
use App\Repository\EventRepository;
use App\Repository\GuestRepository;
use App\Repository\InboundMessageRepository;
use Closure;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Who a message reaches by email and why the rest can't be told (sc-3942, an opt-out sc-3969): the check before Send and the send itself read this one rule, so their counts never drift. */
final readonly class GuestReach
{
    public const string BEFORE_YOU_COME_TEXT_ORDER = "(NULLIF(g.email, '') IS NOT NULL), g.replied_at NULLS LAST";

    private const int CHUNK = 500;

    public function __construct(
        private GuestAudienceResolver $guestAudienceResolver,
        private GuestRepository $guestRepository,
        private InboundMessageRepository $inboundMessages,
        private GuestSuppressions $guestSuppressions,
        private EventSmsDestinations $eventSmsDestinations,
        private EmailSuppressions $emailSuppressions,
        private WhatsAppConsents $whatsAppConsents,
        private WhatsAppNoticeTemplate $whatsAppNoticeTemplate,
        private WhatsAppReminderTemplate $whatsAppReminderTemplate,
        private EventRepository $eventRepository,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param array<string, string> $replyAddresses
     *
     * @return list<PlannedDelivery> one per guest in the audience, in the resolver's order
     */
    public function plan(Event $event, Audience $audience, array $replyAddresses = []): array
    {
        $ids = [];
        $after = null;

        do {
            $chunk = $this->guestAudienceResolver->resolve($audience, $after, self::CHUNK);
            $ids = [...$ids, ...$chunk];
            $after = Iter\last($chunk);
        } while (self::CHUNK === Iter\count($chunk));

        return $this->deliveries($event->getOrganisation()->getId(), $ids, $replyAddresses);
    }

    /**
     * @param array<string, string> $replyAddresses
     * @param list<Uuid>            $ids
     *
     * @return list<PlannedDelivery> one per guest still on the event, in the order given
     */
    public function deliveries(Uuid $organisation, array $ids, array $replyAddresses = []): array
    {
        if ([] === $ids) {
            return [];
        }

        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => $ids])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $addresses = Vec\filter_nulls(Vec\map(Vec\values($guests), static fn (Guest $guest): ?string => $replyAddresses[$guest->getId()->toRfc4122()] ?? $guest->getEmail()));
        $stopped = $this->guestSuppressions->among($organisation, GuestChannel::Email, $addresses);
        $suppressed = $this->emailSuppressions->reasonsAmong($addresses);

        return Vec\filter_nulls(Vec\map($ids, static function (Uuid $id) use ($guests, $stopped, $suppressed, $replyAddresses): ?PlannedDelivery {
            $guest = $guests[$id->toRfc4122()] ?? null;

            if (null === $guest || $guest->isErased()) {
                return null;
            }

            $address = $replyAddresses[$id->toRfc4122()] ?? $guest->getEmail();
            $report = null === $address ? null : ($suppressed[EmailAddressHash::normalised($address)] ?? null);
            $reason = match (true) {
                null === $address || '' === $address => DeliveryNotSentReason::NoAddress,
                MailProviderReport::Complained === $report => DeliveryNotSentReason::Complained,
                MailProviderReport::Bounced === $report || ($guest->isEmailBouncing() && Str\lowercase($address) === Str\lowercase($guest->getEmail() ?? '')) => DeliveryNotSentReason::Bouncing,
                isset($stopped[$address]) => $stopped[$address]->notSent(),
                default => null,
            };

            return new PlannedDelivery($id, $guest->getFullName() ?? '', '' === $address ? null : $address, $reason);
        }));
    }

    /**
     * An automatic message's deliveries (epic 36, §9; sc-112821): on each offered channel the guest's invitation was delivered on, a channel they have stopped since recorded Not sent with why, and by email when none of those is left, as to a guest Soirely delivered no invitation to. Texts and WhatsApp messages follow the invitation, never a number given later. A WhatsApp message goes only while its template is approved as Utility in the guest's language, and takes the place of a text (sc-181859).
     *
     * @param list<Uuid>                $ids
     * @param list<NotificationChannel> $offered
     *
     * @return list<array{NotificationChannel, PlannedDelivery}> in the order given, each guest's invitation's channels first, then the email it falls back to
     */
    public function automatic(Uuid $event, array $ids, array $offered): array
    {
        $found = $this->eventRepository->find($event);

        if (null === $found || [] === $ids) {
            return [];
        }

        $emails = $this->deliveries($found->getOrganisation()->getId(), $ids);
        $texts = !Iter\contains($offered, NotificationChannel::Sms) ? [] : Dict\from_entries(Vec\map(
            $this->texts($found, $emails),
            static fn (PlannedDelivery $text): array => [$text->recipientId->toRfc4122(), $text],
        ));
        $whatsApps = !Iter\contains($offered, NotificationChannel::WhatsApp) ? [] : $this->reminderWhatsApps($found, $emails);
        $invited = $this->invitedBy($event, $ids);
        $rows = [];

        foreach ($emails as $email) {
            $id = $email->recipientId->toRfc4122();
            $went = $invited[$id] ?? [];
            $text = $texts[$id] ?? null;
            $whatsApp = Iter\contains($went, NotificationChannel::WhatsApp) ? $whatsApps[$id] ?? null : null;
            $byInvitation = Vec\filter_nulls([
                Iter\contains($went, NotificationChannel::Email) ? [NotificationChannel::Email, $email] : null,
                null !== $whatsApp ? [NotificationChannel::WhatsApp, $whatsApp] : null,
                null !== $text && Iter\contains($went, NotificationChannel::Sms) && true !== $whatsApp?->isQueued() ? [NotificationChannel::Sms, $text] : null,
            ]);

            if (!Iter\contains($went, NotificationChannel::Email) && !Iter\any($byInvitation, static fn (array $row): bool => $row[1]->isQueued())) {
                $byInvitation[] = [NotificationChannel::Email, $email];
            }

            $rows = [...$rows, ...$byInvitation];
        }

        return $rows;
    }

    /**
     * @param list<PlannedDelivery> $emails
     *
     * @return array<string, PlannedDelivery> by guest, each WhatsApp message as whatsApp() plans it; none to a guest whose language the template is not approved in as Utility
     */
    private function reminderWhatsApps(Event $event, array $emails): array
    {
        $guests = Dict\from_entries(Vec\map(
            Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($emails, static fn (PlannedDelivery $email): Uuid => $email->recipientId)])),
            static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest],
        ));
        $planned = [];

        foreach ($this->whatsApp($event, $emails) as $message) {
            $id = $message->recipientId->toRfc4122();
            $guest = $guests[$id] ?? null;

            if (null !== $guest && (!$message->isQueued() || $this->whatsAppReminderTemplate->available(GuestLanguage::forMessage($guest)))) {
                $planned[$id] = $message;
            }
        }

        return $planned;
    }

    /**
     * Before you come's deliveries (sc-4329): an email to every guest, one with no address recorded Not reached; with its texts on, one more message to every guest with a mobile as well, by WhatsApp to a number that agreed to it and by text otherwise. The texts come first for guests with no email, then in the order the guests said Coming, so a balance that covers only some is spent on them in that order.
     *
     * @param list<Uuid> $ids
     *
     * @return list<array{NotificationChannel, PlannedDelivery}>
     */
    public function bySwitches(Uuid $event, array $ids, bool $emails, bool $texts): array
    {
        $found = $this->eventRepository->find($event);

        if (null === $found || [] === $ids) {
            return [];
        }

        $planned = $this->deliveries($found->getOrganisation()->getId(), $ids);
        $rows = $emails ? Vec\map($planned, static fn (PlannedDelivery $email): array => [NotificationChannel::Email, $email]) : [];

        if (!$texts) {
            return $rows;
        }

        $whatsApp = Dict\from_entries(Vec\map(
            Vec\filter($this->whatsApp($found, $planned), static fn (PlannedDelivery $message): bool => $message->isQueued()),
            static fn (PlannedDelivery $message): array => [$message->recipientId->toRfc4122(), $message],
        ));
        $textsOut = Vec\map(
            Vec\filter($this->texts($found, $planned), static fn (PlannedDelivery $text): bool => null !== $text->address),
            static fn (PlannedDelivery $text): array => isset($whatsApp[$text->recipientId->toRfc4122()])
                ? [NotificationChannel::WhatsApp, $whatsApp[$text->recipientId->toRfc4122()]]
                : [NotificationChannel::Sms, $text],
        );
        $ranks = $this->textPriorityRanks($ids);

        return [...$rows, ...Vec\sort_by(
            $textsOut,
            static fn (array $row): int => $ranks[$row[1]->recipientId->toRfc4122()] ?? \PHP_INT_MAX,
        )];
    }

    /**
     * @param list<PlannedDelivery> $emails       the guests the message is for, from plan()
     * @param array<string, string> $replyNumbers
     * @param list<string>          $atOnce       the guests whose text goes whatever the hour, as a change that is a call-off does (sc-4330)
     *
     * @return list<PlannedDelivery> one text per guest, in the same order: queued to their mobile, or Not sent with why (no mobile, stopped texts)
     */
    public function texts(Event $event, array $emails, array $atOnce = [], array $replyNumbers = []): array
    {
        $numbers = $replyNumbers + $this->mobiles($emails);
        $stopped = $this->guestSuppressions->among($event->getOrganisation()->getId(), GuestChannel::Texts, Vec\values(Vec\filter_nulls($numbers)));
        $quiet = $this->quietHoursBut($event, $atOnce);

        return Vec\map($emails, function (PlannedDelivery $delivery) use ($numbers, $stopped, $quiet): PlannedDelivery {
            $number = $numbers[$delivery->recipientId->toRfc4122()] ?? null;
            $country = EventSmsDestinations::country($number);
            $reason = match (true) {
                null === $number => DeliveryNotSentReason::NoAddress,
                isset($stopped[$number]) => DeliveryNotSentReason::OptedOut,
                null !== $country && $this->eventSmsDestinations->closed($country) => DeliveryNotSentReason::SmsDestinationUnavailable,
                default => null,
            };

            return new PlannedDelivery($delivery->recipientId, $delivery->name, $number, $reason, null === $reason && null !== $number ? $quiet($delivery->recipientId, $number) : null);
        });
    }

    /**
     * Each guest counted once, in this order: no mobile, stopped WhatsApp (by STOP or the switch), not agreed (sc-110578).
     *
     * @param list<PlannedDelivery> $emails       the guests the message is for, from plan()
     * @param array<string, string> $replyNumbers
     * @param list<string>          $atOnce       the guests whose message goes whatever the hour
     *
     * @return list<PlannedDelivery> one WhatsApp message per guest, in the same order: queued to their mobile, or Not sent with why
     */
    public function whatsApp(Event $event, array $emails, array $atOnce = [], array $replyNumbers = [], bool $answer = false): array
    {
        $organisation = $event->getOrganisation()->getId();
        $numbers = $replyNumbers + $this->mobiles($emails);
        $known = Vec\values(Vec\filter_nulls($numbers));
        $stopped = $this->guestSuppressions->among($organisation, GuestChannel::WhatsApp, $known);
        $agreed = $this->whatsAppConsents->recordedAmong($organisation, $known);
        $quiet = $this->quietHoursBut($event, $atOnce);

        return Vec\map($emails, function (PlannedDelivery $delivery) use ($event, $numbers, $stopped, $agreed, $quiet, $answer): PlannedDelivery {
            $number = $numbers[$delivery->recipientId->toRfc4122()] ?? null;
            $session = $answer && null !== $number && $this->whatsAppSessionOpen($event, $delivery->recipientId, $number);
            $reason = match (true) {
                null === $number => DeliveryNotSentReason::NoAddress,
                isset($stopped[$number]) => DeliveryNotSentReason::OptedOut,
                !isset($agreed[$number]) && !$session => DeliveryNotSentReason::NoWhatsAppConsent,
                $answer && !$session && !$this->answerTemplateAvailable($event, $delivery->recipientId) => DeliveryNotSentReason::WhatsAppNoticeUnavailable,
                default => null,
            };

            return new PlannedDelivery($delivery->recipientId, $delivery->name, $number, $reason, null === $reason && null !== $number ? $quiet($delivery->recipientId, $number) : null);
        });
    }

    private function answerTemplateAvailable(Event $event, Uuid $guestId): bool
    {
        $guest = $this->guestRepository->findOneInEvent($event->getId(), $guestId);

        return null !== $guest && $this->whatsAppNoticeTemplate->available(GuestLanguage::forMessage($guest));
    }

    public function answerSessionOpen(Event $event, Guest $guest): bool
    {
        $question = $this->inboundMessages->latestQuestion($event, $guest->getId());
        $number = InboundChannel::WhatsApp === $question?->getChannel() ? $question->getSender() : $guest->getMobile();

        return null !== $number && $this->whatsAppSessionOpen($event, $guest->getId(), $number);
    }

    public function whatsAppSessionOpen(Event $event, Uuid $guest, string $number): bool
    {
        $ends = $this->inboundMessages->whatsAppSessionEnds($event, $guest, $number);

        return null !== $ends && $this->clock->now() < $ends;
    }

    /** Read again as a text or a WhatsApp message is handed over, since a number can stop them while it waits (sc-3946). A number that is no guest agreed by its own code (sc-14611). */
    public function refusalAtHandOver(Uuid $organisation, GuestChannel $channel, string $number, bool $toGuest = true): ?DeliveryNotSentReason
    {
        return match (true) {
            GuestChannel::Email === $channel => null,
            GuestChannel::WhatsApp === $channel && $toGuest => $this->whatsAppConsents->refusal($organisation, $number),
            [] === $this->guestSuppressions->among($organisation, $channel, [$number]) => null,
            default => DeliveryNotSentReason::OptedOut,
        };
    }

    /** Quiet hours as they stand at the hand-over: a hold for credits, or a retry, can come due at night (sc-3946). */
    public function releaseAt(Uuid $event, string $number, bool $atOnce = false): ?DateTimeImmutable
    {
        $found = $this->eventRepository->find($event);

        return null === $found || $atOnce ? null : $this->quietHours($found)($number);
    }

    /**
     * @param list<Uuid> $ids
     *
     * @return array<string, int>
     */
    private function textPriorityRanks(array $ids): array
    {
        return Type\dict(Type\string(), Type\int())->coerce($this->connection->fetchAllKeyValue(
            Str\format(<<<'SQL'
                SELECT g.id, DENSE_RANK() OVER (ORDER BY %s)
                FROM guests g
                WHERE g.id IN (:ids)
                SQL, self::BEFORE_YOU_COME_TEXT_ORDER),
            ['ids' => Vec\map($ids, static fn (Uuid $id): string => $id->toRfc4122())],
            ['ids' => ArrayParameterType::STRING],
        ));
    }

    /**
     * @param list<Uuid> $ids
     *
     * @return array<string, list<NotificationChannel>> by guest id, each channel their invitation was not reported bounced on (sc-3971)
     */
    private function invitedBy(Uuid $event, array $ids): array
    {
        $rows = Type\vec(Type\shape(['recipient_id' => Type\string(), 'channel' => Type\string()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT DISTINCT d.recipient_id, d.channel
                FROM notification_deliveries d
                WHERE d.type = :type
                  AND d.source_id IN (SELECT id::text FROM guest_messages WHERE event_id = :event AND kind = :invitation)
                  AND d.recipient_id IN (:ids)
                  AND d.channel IN (:channels)
                  AND d.status = :sent
                  AND (d.provider_report IS NULL OR d.provider_report <> :bounced)
                SQL,
            [
                'type' => GuestMessageNotice::NAME,
                'event' => $event->toRfc4122(),
                'invitation' => GuestMessageKind::Invitation->value,
                'ids' => Vec\map($ids, static fn (Uuid $id): string => $id->toRfc4122()),
                'channels' => [NotificationChannel::Email->value, NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
                'sent' => NotificationDeliveryStatus::Sent->value,
                'bounced' => MailProviderReport::Bounced->value,
            ],
            ['ids' => ArrayParameterType::STRING, 'channels' => ArrayParameterType::STRING],
        ));
        $invited = [];

        foreach ($rows as $row) {
            $invited[$row['recipient_id']][] = NotificationChannel::from($row['channel']);
        }

        return $invited;
    }

    /**
     * @param list<PlannedDelivery> $emails
     *
     * @return array<string, ?string> each guest's mobile by their id, null for none
     */
    private function mobiles(array $emails): array
    {
        $guests = Type\vec(Type\instance_of(Guest::class))->coerce($this->guestRepository->findBy(['id' => Vec\map($emails, static fn (PlannedDelivery $delivery): Uuid => $delivery->recipientId)]));

        return Dict\from_entries(Vec\map($guests, static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), WhatsAppConsents::number($guest)]));
    }

    /**
     * @param list<string> $atOnce
     *
     * @return Closure(Uuid, string): ?DateTimeImmutable quietHours(), for every guest but those
     */
    private function quietHoursBut(Event $event, array $atOnce): Closure
    {
        $quiet = $this->quietHours($event);
        $exempt = Dict\from_keys($atOnce, static fn (): bool => true);

        return static fn (Uuid $guest, string $number): ?DateTimeImmutable => isset($exempt[$guest->toRfc4122()]) ? null : $quiet($number);
    }

    /** @return Closure(string): ?DateTimeImmutable when a text or a WhatsApp message to the number may go: 09:00 their time when it is night there, at once otherwise and while the event is Happening now, when it is about tonight */
    private function quietHours(Event $event): Closure
    {
        $now = $this->clock->now();
        $waits = EventPhase::HappeningNow !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
        $eventZone = new DateTimeZone($event->getTimeZone());

        return static fn (string $number): ?DateTimeImmutable => $waits ? SmsQuietHours::releaseAt($now, SmsRecipientZoneResolver::resolve($number, $eventZone, $now)) : null;
    }
}
