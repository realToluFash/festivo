<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Entity\Event;
use App\Enum\DeliveryNotSentReason;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** Before you come as Messages lists it (sc-4329): one send, "Automatic · Before you come", whose audience is the day's and every guest reached by it since, a late Coming or a text sent once its SMS and WhatsApp were turned on. */
final readonly class BeforeYouComeSends
{
    public const string NAME = 'beforeYouCome';

    public const string ID = 'before-you-come';

    private const array AUDIENCE = [NotificationDeliveryStatus::Pending, NotificationDeliveryStatus::Sent, NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::TooLate];

    public function __construct(
        private Connection $connection,
        private GuestMessageSerialiser $guestMessageSerialiser,
    ) {
    }

    /** @return list<array<string, mixed>> the one send, once it has anybody in it */
    public function list(Event $event): array
    {
        $details = $this->details($event, false);

        if (null === $details) {
            return [];
        }

        return [[...$details, 'deliveries' => Iter\count(Vec\unique(Vec\map($details['deliveries'], static fn (array $delivery): string => Type\string()->coerce($delivery['guestId']))))]];
    }

    /** @return array<string, mixed>|null */
    public function details(Event $event, bool $addresses): ?array
    {
        $sources = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT source_id FROM notification_deliveries WHERE type = :type AND event_id = :event GROUP BY source_id ORDER BY MIN(due_at)',
            ['type' => BeforeYouCome::NAME, 'event' => $event->getId()->toRfc4122()],
        ));
        $deliveries = Vec\flat_map($sources, fn (string $source): array => $this->guestMessageSerialiser->deliveries(BeforeYouCome::NAME, $source, $addresses, self::AUDIENCE));

        if ([] === $deliveries) {
            return null;
        }

        $sentAt = $this->connection->fetchOne(
            'SELECT MIN(due_at) FROM notification_deliveries WHERE type = :type AND event_id = :event',
            ['type' => BeforeYouCome::NAME, 'event' => $event->getId()->toRfc4122()],
        );

        return [
            'id' => self::ID,
            'name' => self::NAME,
            'channels' => Vec\sort(Vec\unique(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['channel'])))),
            'sentAt' => new DateTimeImmutable(Type\string()->coerce($sentAt))->format(DateTimeInterface::ATOM),
            'reached' => GuestMessageSerialiser::reached($deliveries),
            'noEmail' => self::noEmail($deliveries),
            'deliveries' => $deliveries,
            'sending' => GuestMessageSerialiser::sending($deliveries),
        ];
    }

    /**
     * The guests it reached by nothing because they have no email address and no text went to them: its summary's "{count} with no email address".
     *
     * @param list<array<string, mixed>> $deliveries
     */
    private static function noEmail(array $deliveries): int
    {
        $byGuest = Dict\group_by($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['guestId']));

        return Iter\count(Vec\filter(Vec\values($byGuest), static fn (array $theirs): bool => Iter\all(
            $theirs,
            static fn (array $delivery): bool => NotificationChannel::Email->value === $delivery['channel'] && DeliveryNotSentReason::NoAddress->value === $delivery['reason'],
        )));
    }
}
