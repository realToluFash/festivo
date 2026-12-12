<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Domain\Messaging\Credits\WaitingForCredits;
use App\Entity\Event;
use App\Enum\NotificationDeliveryStatus;
use App\Repository\GuestMessageRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** An event's messages in numbers, as Messages shows them (sc-3992): how many are scheduled and when the next goes, how many deliveries Bounced or were Not sent, and how many wait for credits. No text, recipient or address. */
final readonly class GuestMessageCounts
{
    public function __construct(
        private GuestMessageRepository $guestMessageRepository,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private WaitingForCredits $waitingForCredits,
    ) {
    }

    /** @return array{scheduled: int, nextGoesAt: ?string, bounced: int, notSent: int, heldForCredits: int} */
    public function of(Event $event): array
    {
        $messages = $this->guestMessageRepository->findOn($event);
        $listed = $this->guestMessageSerialiser->list($messages);
        $scheduled = Vec\filter($listed, static fn (array $message): bool => Iter\contains([GuestMessageSerialiser::SCHEDULED, GuestMessageSerialiser::COUNTDOWN], $message['state']));
        $goes = Vec\sort(Vec\filter_nulls(Vec\map($scheduled, static fn (array $message): ?string => Type\nullable(Type\string())->coerce($message['sendsAt'] ?? $message['goesAt'] ?? null))), static fn (string $one, string $other): int => new DateTimeImmutable($one) <=> new DateTimeImmutable($other));
        $states = Vec\flat_map($messages, fn ($message): array => Vec\map(
            $this->guestMessageSerialiser->deliveries(GuestMessageNotice::NAME, $message->getId()->toRfc4122(), false, NotificationDeliveryStatus::cases()),
            static fn (array $delivery): mixed => $delivery['state'],
        ));

        return [
            'scheduled' => Iter\count($scheduled),
            'nextGoesAt' => null === ($goes[0] ?? null) ? null : new DateTimeImmutable($goes[0])->setTimezone(new DateTimeZone($event->getTimeZone()))->format(\DATE_ATOM),
            'bounced' => Iter\count(Vec\filter($states, static fn (mixed $state): bool => GuestMessageSerialiser::BOUNCED === $state)),
            'notSent' => Iter\count(Vec\filter($states, static fn (mixed $state): bool => GuestMessageSerialiser::NOT_SENT === $state)),
            'heldForCredits' => $this->waitingForCredits->toGuestsOn($event),
        ];
    }
}
