<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Domain\Messaging\GuestMessages\GuestMessageTolds;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Entity\Event;
use App\Entity\Guest;
use App\Enum\DeliveryNotSentReason;
use App\Enum\GuestReply;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Repository\GuestRepository;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Before you come as Messages lists it (sc-4329): one send, "Automatic · Before you come", whose audience is the day's and every guest reached by it since, a late Coming or a text sent once its SMS and WhatsApp were turned on. */
final readonly class BeforeYouComeSends
{
    public const string NAME = 'beforeYouCome';

    private const array AUDIENCE = [NotificationDeliveryStatus::Pending, NotificationDeliveryStatus::Sent, NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::TooLate];

    public function __construct(
        private GuestMessageTolds $guestMessageTolds,
        private Connection $connection,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private GuestRepository $guestRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return list<array<string, mixed>> the one send, once it has anybody in it */
    public function list(Event $event): array
    {
        $details = $this->details($event, false);

        if (null === $details) {
            return [];
        }

        return [[...Dict\filter_keys($details, static fn (string $key): bool => !Iter\contains(['noEmailGuests', 'recoveryGuests', 'told', 'updated'], $key)), 'deliveries' => Iter\count(Vec\unique(Vec\map($details['deliveries'], static fn (array $delivery): string => Type\string()->coerce($delivery['guestId']))))]];
    }

    /** @return array<string, mixed>|null */
    public function details(Event $event, bool $addresses): ?array
    {
        $deliveries = $this->guestMessageSerialiser->deliveries(BeforeYouCome::NAME, $event, $addresses, self::AUDIENCE);

        if ([] === $deliveries) {
            return null;
        }

        $channels = Vec\sort(Vec\unique(Vec\map(Vec\filter($deliveries, static fn (array $delivery): bool => !isset($delivery['recovery'])), static fn (array $delivery): string => Type\string()->coerce($delivery['channel']))));
        $ids = Vec\unique(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId'])));
        $guests = Dict\reindex(
            $this->guestRepository->findBy(['event' => $event, 'id' => Vec\map($ids, Uuid::fromString(...)), 'removedAt' => null]),
            static fn (Guest $guest): string => $guest->getId()->toRfc4122(),
        );
        $deliveries = Vec\filter($deliveries, static fn (array $delivery): bool => isset($guests[$delivery['guestId']]));
        $recoveryGuests = $event->sendsBeforeYouCome() && $this->clock->now() < $event->getStartsAt()
            ? Vec\filter($ids, static fn (string $id): bool => GuestReply::Coming === ($guests[$id] ?? null)?->getReply())
            : [];

        $sentAt = $this->connection->fetchOne(
            'SELECT MIN(due_at) FROM notification_deliveries WHERE type = :type AND event_id = :event',
            ['type' => BeforeYouCome::NAME, 'event' => $event->getId()->toRfc4122()],
        );

        $told = Dict\filter_keys($this->guestMessageTolds->on($event), static fn (string $id): bool => isset($guests[$id]));
        $noEmail = Vec\filter($this->noEmail($deliveries), static fn (string $id): bool => !isset($told[$id]));

        return [
            'id' => BeforeYouComeNoticeInterface::ID,
            'name' => self::NAME,
            'channels' => $channels,
            'sentAt' => new DateTimeImmutable(Type\string()->coerce($sentAt))->format(DateTimeInterface::ATOM),
            'reached' => GuestMessageSerialiser::reached($deliveries, Vec\keys($told)),
            'told' => (object) $told,
            'updated' => (object) $this->guestMessageSerialiser->updated($event->getId()->toRfc4122(), BeforeYouCome::NAME),
            'noEmail' => Iter\count($noEmail),
            'noEmailGuests' => $noEmail,
            'recoveryGuests' => $recoveryGuests,
            'deliveries' => $deliveries,
            'sending' => GuestMessageSerialiser::sending($deliveries),
        ];
    }

    /**
     * The guests it reached by nothing because they have no email address and no text went to them, who have a mobile number: its summary's "{count} with no email address", and Who it reached's group of that name (sc-159881). A guest with neither stays in No email or phone.
     *
     * @param list<array<string, mixed>> $deliveries
     *
     * @return list<string>
     */
    private function noEmail(array $deliveries): array
    {
        $byGuest = Dict\group_by($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId']));
        $emailOnly = Vec\keys(Dict\filter($byGuest, static fn (array $theirs): bool => Iter\all(
            $theirs,
            static fn (array $delivery): bool => NotificationChannel::Email->value === $delivery['channel'] && DeliveryNotSentReason::NoAddress->value === $delivery['reason'],
        )));

        if ([] === $emailOnly) {
            return [];
        }

        $withMobile = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT id FROM guests WHERE id IN (:guests) AND mobile IS NOT NULL AND mobile <> ''
                SQL,
            ['guests' => $emailOnly],
            ['guests' => ArrayParameterType::STRING],
        ));

        return Vec\filter($emailOnly, static fn (string $guest): bool => Iter\contains($withMobile, $guest));
    }
}
