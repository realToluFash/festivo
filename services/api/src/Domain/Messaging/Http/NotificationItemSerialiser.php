<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Http;

use App\Domain\Messaging\Interfaces\ReplacesBellContextInterface;
use App\Entity\NotificationItem;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/** The bell's item shape (sc-3980 Design, #7475 and #13415): the client derives nothing, so `eventAvailable` is answered here. */
final readonly class NotificationItemSerialiser
{
    /** @var list<string> */
    private array $typesReplacingContext;

    /** @param iterable<ReplacesBellContextInterface> $typesReplacingContext */
    public function __construct(
        private Connection $connection,
        #[AutowireIterator(ReplacesBellContextInterface::BELL_CONTEXT_TAG)]
        iterable $typesReplacingContext,
    ) {
        $this->typesReplacingContext = Vec\map($typesReplacingContext, static fn (ReplacesBellContextInterface $type): string => $type->name());
    }

    /**
     * @param list<NotificationItem> $items
     *
     * @return list<array{id: string, category: string, title: string, lines: list<string>, eventId: ?string, eventName: ?string, eventAvailable: bool, muted: bool, place: ?string, read: bool, createdAt: string, hideCreatedAt?: true}>
     */
    public function items(array $items): array
    {
        if ([] === $items) {
            return [];
        }

        $eventIds = Vec\unique(Vec\filter_nulls(Vec\map($items, static fn (NotificationItem $item): ?string => $item->getEventId()?->toRfc4122())));
        $available = $this->availableEvents($eventIds);
        $deliveryTypes = Type\dict(Type\string(), Type\string())->coerce($this->connection->fetchAllKeyValue(
            'SELECT id, type FROM notification_deliveries WHERE id IN (:ids)',
            ['ids' => Vec\map($items, static fn (NotificationItem $item): string => $item->getId()->toRfc4122())],
            ['ids' => ArrayParameterType::STRING],
        ));

        return Vec\map($items, fn (NotificationItem $item): array => $this->item(
            $item,
            Iter\contains($available, $item->getEventId()?->toRfc4122()),
            $deliveryTypes[$item->getId()->toRfc4122()] ?? null,
        ));
    }

    /** @return array{id: string, category: string, title: string, lines: list<string>, eventId: ?string, eventName: ?string, eventAvailable: bool, muted: bool, place: ?string, read: bool, createdAt: string, hideCreatedAt?: true} */
    public function item(NotificationItem $item, bool $eventAvailable, ?string $deliveryType = null): array
    {
        return [
            'id' => $item->getId()->toRfc4122(),
            'category' => $item->getCategory(),
            'title' => $item->getTitle(),
            'lines' => $item->getLines(),
            'eventId' => $item->getEventId()?->toRfc4122(),
            'eventName' => $item->getEventName(),
            'eventAvailable' => null !== $item->getEventId() && $eventAvailable,
            'muted' => $item->isMuted(),
            'place' => $item->getPlace(),
            'read' => null !== $item->getReadAt(),
            'createdAt' => $item->getCreatedAt()->format(\DATE_ATOM),
            ...(Iter\contains($this->typesReplacingContext, $deliveryType) ? ['hideCreatedAt' => true] : []),
        ];
    }

    /**
     * @param list<string> $eventIds
     *
     * @return list<string> those still there: not deleted, nor their organisation
     */
    private function availableEvents(array $eventIds): array
    {
        if ([] === $eventIds) {
            return [];
        }

        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            <<<'SQL'
                SELECT e.id FROM events e
                JOIN organisations o ON o.id = e.organisation_id
                WHERE e.id IN (:ids) AND e.deleted_at IS NULL AND o.deleted_at IS NULL
                SQL,
            ['ids' => $eventIds],
            ['ids' => ArrayParameterType::STRING],
        ));
    }
}
