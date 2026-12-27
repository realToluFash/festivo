<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Domain\Messaging\Model\PlannedDelivery;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Enum\DeliveryNotSentReason;
use App\Enum\ErrorCode;
use App\Enum\GuestChannel;
use App\Enum\NotificationChannel;
use App\Enum\NotificationHold;
use App\Http\Exception\ApiException;
use Closure;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Who a message has not reached, and which of them a recovery send may go to (sc-3966), grouped as Who it reached groups them: each channel by its latest delivery. */
final readonly class NotReached
{
    public const string IN_PROGRESS = 'inProgress';
    public const string HELD = 'held';
    public const string BOUNCED = 'bounced';
    public const string FAILED = 'failed';
    public const string NOT_CONFIRMED = 'notConfirmed';
    public const string TOO_LATE = 'tooLate';
    public const string OPTED_OUT = 'optedOut';
    public const string SKIPPED = 'skipped';
    public const string CANT = 'cant';
    /** Sent with no channel ticked: on their page, told by nothing (sc-3966). */
    public const string UNTOLD = 'untold';
    public const string REACHED = 'reached';

    private const array ORDER = [self::IN_PROGRESS, self::HELD, self::BOUNCED, self::FAILED, self::NOT_CONFIRMED, self::TOO_LATE, self::OPTED_OUT, self::SKIPPED, self::CANT, self::UNTOLD];

    private const int NOT_CONFIRMED_AFTER = 24 * 60 * 60;

    public function __construct(
        private AutomaticSendsInterface $automaticSends,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private GuestMessageTolds $guestMessageTolds,
        private ClockInterface $clock,
        private GuestReach $guestReach,
        private GuestMessageLooks $guestMessageLooks,
    ) {
    }

    /** @return array{guestIds: list<string>, inProgress: int, held: int, notConfirmed: list<string>} */
    public function resendable(GuestMessage|Event $message): array
    {
        $groups = $this->groups($message, recovery: true);

        return [
            'guestIds' => Vec\keys(Dict\filter($groups, static fn (array $guest): bool => !Iter\contains([self::REACHED, self::IN_PROGRESS, self::HELD], $guest['group']))),
            'inProgress' => Iter\count(Dict\filter($groups, static fn (array $guest): bool => self::IN_PROGRESS === $guest['group'])),
            'held' => Iter\count(Dict\filter($groups, static fn (array $guest): bool => self::HELD === $guest['group'])),
            'notConfirmed' => Vec\keys(Dict\filter($groups, static fn (array $guest): bool => self::NOT_CONFIRMED === $guest['group'])),
        ];
    }

    public function assertInAudience(GuestMessage|Event $message, string $guestId): void
    {
        if (!isset($this->groups($message)[$guestId])) {
            throw ApiException::notFound('access.not_found');
        }
    }

    /** @param list<GuestChannel> $channels Send to {name} again goes to one guest the message has not reached, on channels it is not still telling them by: a text in progress leaves a bounced email free to go again. */
    public function assertResendable(GuestMessage|Event $message, string $guestId, array $channels): void
    {
        $guest = $this->groups($message, recovery: true)[$guestId] ?? null;
        $busy = null === $guest ? [] : Vec\filter($channels, static fn (GuestChannel $channel): bool => Iter\contains([self::IN_PROGRESS, self::HELD], $guest['channels'][$channel->value] ?? null));

        if (null === $guest || self::REACHED === $guest['group'] || [] !== $busy) {
            throw ApiException::conflict('guest_message.not_resendable');
        }
    }

    /** Try SMS instead goes to a not-reached guest with no channel in progress, held or too late, and no text for this message yet; whether their number takes texts is the check's to say. */
    public function assertTextable(GuestMessage|Event $message, string $guestId): void
    {
        $guest = $this->groups($message, recovery: true)[$guestId] ?? null;

        if (null === $guest || !self::offersText($guest)) {
            throw ApiException::conflict('guest_message.not_resendable');
        }

        $event = $message instanceof Event ? $message : $message->getEvent();
        $text = Iter\first($this->guestReach->texts($event, $this->guestReach->deliveries($event->getOrganisation()->getId(), [Uuid::fromString($guestId)])));
        if (DeliveryNotSentReason::SmsDestinationUnavailable === $text?->notSent) {
            throw new ApiException(ErrorCode::Conflict, 'guest_message.sms_destination_unavailable', members: [
                'reason' => DeliveryNotSentReason::SmsDestinationUnavailable->value,
                'country' => EventSmsDestinations::country($text->address),
            ]);
        }

        if ($message instanceof Event && true !== $text?->isQueued()) {
            throw ApiException::conflict('guest_message.not_resendable');
        }
    }

    /** @param array{group: string, lines: list<string>, channels: array<string, string>, texted: bool, textRefused: bool} $guest */
    private static function offersText(array $guest): bool
    {
        return self::REACHED !== $guest['group'] && !$guest['texted'] && [] === Vec\filter($guest['lines'], static fn (string $group): bool => Iter\contains([self::IN_PROGRESS, self::HELD, self::TOO_LATE], $group));
    }

    /** @return list<string> The guests Try SMS instead is offered to: as assertTextable has them, with a mobile number that has not stopped texts (sc-3946). */
    public function textable(GuestMessage|Event $message): array
    {
        $candidates = Vec\keys(Dict\filter($this->groups($message, recovery: true), self::offersText(...)));

        return [] === $candidates ? [] : $this->withLiveNumbers($message, $candidates);
    }

    /** @return list<string> The guests Tell on WhatsApp is offered to (sc-115363): every one not reached, as Mark as told in person is, with a mobile number that has not stopped texts. */
    public function whatsAppable(GuestMessage $message): array
    {
        $candidates = Vec\keys(Dict\filter($this->groups($message), static fn (array $guest): bool => self::REACHED !== $guest['group']));

        return [] === $candidates ? [] : $this->numbersWhere($message, $candidates, static fn (PlannedDelivery $text): bool => $text->isQueued() || DeliveryNotSentReason::SmsDestinationUnavailable === $text->notSent);
    }

    /** @return list<string> The guests not reached whose mobile number has stopped texts (sc-3946), but for one whose text for this message was refused for it, whose SMS line already says so: their row says so whether or not a text went (sc-115363). */
    public function textsStopped(GuestMessage $message): array
    {
        $candidates = Vec\keys(Dict\filter($this->groups($message), static fn (array $guest): bool => self::REACHED !== $guest['group'] && !$guest['textRefused']));

        return [] === $candidates ? [] : $this->numbersWhere($message, $candidates, static fn (PlannedDelivery $text): bool => DeliveryNotSentReason::OptedOut === $text->notSent);
    }

    /**
     * @param list<string> $guestIds
     *
     * @return list<string> those of them with a mobile number that has not stopped texts (sc-3946)
     */
    private function withLiveNumbers(GuestMessage|Event $message, array $guestIds): array
    {
        return $this->numbersWhere($message, $guestIds, static fn (PlannedDelivery $text): bool => null === $text->notSent && null !== $text->address);
    }

    /**
     * @param list<string>                  $guestIds
     * @param Closure(PlannedDelivery):bool $standing how a text to their mobile number would stand now
     *
     * @return list<string>
     */
    private function numbersWhere(GuestMessage|Event $message, array $guestIds, Closure $standing): array
    {
        $event = $message instanceof Event ? $message : $message->getEvent();
        $texts = $this->guestReach->texts($event, $this->guestReach->deliveries($event->getOrganisation()->getId(), Vec\map($guestIds, Uuid::fromString(...))));

        return Vec\map(Vec\filter($texts, $standing), static fn (PlannedDelivery $text): string => $text->recipientId->toRfc4122());
    }

    /** @return array<string, array{group: string, lines: list<string>, channels: array<string, string>, texted: bool, textRefused: bool}> each guest of the message, by id */
    private function groups(GuestMessage|Event $message, bool $recovery = false): array
    {
        $now = $this->clock->now();
        $latest = [];
        $seen = [];
        if ($message instanceof Event) {
            $send = $this->automaticSends->details($message, BeforeYouComeNoticeInterface::ID, false);
            $deliveries = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($send['deliveries'] ?? []);
            if ($recovery) {
                $eligible = Dict\flip(Type\vec(Type\string())->coerce($send['recoveryGuests'] ?? []));
                $deliveries = Vec\filter($deliveries, static fn (array $delivery): bool => isset($eligible[$delivery['guestId']]));
            }
            $told = $this->guestMessageTolds->on($message);
        } else {
            $deliveries = $this->guestMessageSerialiser->presentDeliveries($message, false);
            $told = $this->guestMessageTolds->on($message->getId()->toRfc4122());
            $seen = $this->guestMessageLooks->on([$message->getId()->toRfc4122()])[$message->getId()->toRfc4122()] ?? [];
            $latest = Dict\from_keys($this->guestMessageSerialiser->notRemoved($message->getWentTo() ?? []), static fn (): array => []);
        }
        $arrived = [];
        foreach ($deliveries as $delivery) {
            $guestId = Type\string()->coerce($delivery['guestId']);
            $latest[$guestId][Type\string()->coerce($delivery['channel'])] = $delivery;

            if (self::REACHED === self::groupOf($delivery, $now)) {
                $arrived[$guestId] = true;
            }
        }

        return Dict\map_with_key($latest, static function (string $guestId, array $channels) use ($told, $now, $arrived, $seen): array {
            $byChannel = Dict\map($channels, static fn (array $delivery): string => self::groupOf($delivery, $now));
            $lines = Vec\values($byChannel);
            $group = match (true) {
                isset($told[$guestId]) || isset($arrived[$guestId]) || isset($seen[$guestId]) => self::REACHED,
                [] === $lines => self::UNTOLD,
                default => Iter\search(self::ORDER, static fn (string $group): bool => Iter\contains($lines, $group)) ?? self::REACHED,
            };
            $text = $channels[GuestChannel::Texts->value] ?? null;

            $skipped = null !== $text && GuestMessageSerialiser::NOT_SENT === $text['state']
                && Iter\contains([DeliveryNotSentReason::NoAddress->value, DeliveryNotSentReason::SmsDestinationUnavailable->value], $text['reason']);

            return ['group' => $group, 'lines' => $lines, 'channels' => $byChannel, 'texted' => null !== $text && !$skipped, 'textRefused' => null !== $text && DeliveryNotSentReason::OptedOut->value === $text['reason']];
        });
    }

    /** @param array<string, mixed> $delivery */
    private static function groupOf(array $delivery, DateTimeImmutable $now): string
    {
        $at = Type\nullable(Type\string())->coerce($delivery['at']);

        return match ($delivery['state']) {
            GuestMessageSerialiser::QUEUED => NotificationHold::Credits->value === $delivery['held'] ? self::HELD : self::IN_PROGRESS,
            GuestMessageSerialiser::SENT => null !== $at && $now->getTimestamp() - new DateTimeImmutable($at)->getTimestamp() >= self::NOT_CONFIRMED_AFTER ? self::NOT_CONFIRMED : self::IN_PROGRESS,
            GuestMessageSerialiser::BOUNCED => NotificationChannel::Email->value === $delivery['channel'] ? self::BOUNCED : self::FAILED,
            GuestMessageSerialiser::NOT_SENT => match ($delivery['reason']) {
                DeliveryNotSentReason::NoAddress->value, DeliveryNotSentReason::SmsDestinationUnavailable->value => self::CANT,
                DeliveryNotSentReason::Unsubscribed->value, DeliveryNotSentReason::OptedOut->value, DeliveryNotSentReason::NoWhatsAppConsent->value, DeliveryNotSentReason::UsNumber->value => self::OPTED_OUT,
                DeliveryNotSentReason::Bouncing->value, DeliveryNotSentReason::Complained->value => self::SKIPPED,
                DeliveryNotSentReason::TooLate->value, DeliveryNotSentReason::StoppedAfter24Hours->value => self::TOO_LATE,
                default => self::FAILED,
            },
            default => self::REACHED,
        };
    }
}
