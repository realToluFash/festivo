<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Http;

use App\Domain\Event\LocalTimeResolver;
use App\Domain\RunOfShow\EventDay;
use App\Domain\RunOfShow\Model\EarlierItem;
use App\Domain\RunOfShow\Model\EarlierPreview;
use App\Entity\Event;
use App\Enum\EventType;
use DateTimeZone;
use Psl\Iter;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * @phpstan-type Source array{id: string, name: string, type: string, startsOn: string, city: ?string, items: int}
 * @phpstan-type Line array{id: string, title: string, startsAt: string, day: string, lengthMinutes: ?int, place: ?string, ownerRole: ?string, fixedTime: bool, ranMinutes: ?int, leftOut: ?string}
 */
final readonly class EarlierSchedulesSerialiser
{
    public const string SAME_TYPE = 'same_type';

    public const string OTHER_TYPES = 'other_types';

    public const string EVENTS = 'events';

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /**
     * @param list<array{event: Event, items: int}> $sources newest first
     *
     * @return array{typed: bool, groups: list<array{kind: string, sources: list<Source>}>} the event's type first; one list for an event of type Other, or with none of its type
     */
    public function list(Event $event, array $sources): array
    {
        $typed = EventType::Other !== $event->getType();
        [$same, $others] = Vec\partition($sources, static fn (array $source): bool => $typed && $source['event']->getType() === $event->getType());
        $groups = [] === $same ? [self::EVENTS => $others] : [self::SAME_TYPE => $same, self::OTHER_TYPES => $others];
        $shown = [];

        foreach ($groups as $kind => $within) {
            if ([] !== $within) {
                $shown[] = ['kind' => $kind, 'sources' => Vec\map($within, static fn (array $source): array => self::source($source['event'], $source['items']))];
            }
        }

        return ['typed' => $typed, 'groups' => $shown];
    }

    /** @return array{source: Source, finished: bool, seal: string, items: list<Line>} starts in the new event's zone; `leftOut` is the reason in the reader's language */
    public function preview(EarlierPreview $preview, Event $into): array
    {
        $zone = new DateTimeZone($into->getTimeZone());

        return [
            'source' => self::source($preview->source, Iter\count($preview->items)),
            'finished' => $preview->finished,
            'seal' => $preview->seal,
            'items' => Vec\map($preview->items, fn (EarlierItem $item): array => [
                'id' => $item->id,
                'title' => $item->title,
                'startsAt' => LocalTimeResolver::resolve($item->startsAt, $zone)->format(\DATE_ATOM),
                'day' => EventDay::of($item->startsAt),
                'lengthMinutes' => $item->lengthMinutes,
                'place' => $item->place,
                'ownerRole' => $item->ownerRole,
                'fixedTime' => $item->fixedTime,
                'ranMinutes' => $item->ranMinutes,
                'leftOut' => null === $item->leftOut ? null : $this->translator->trans($item->leftOut),
            ]),
        ];
    }

    /** @return Source */
    private static function source(Event $event, int $items): array
    {
        return [
            'id' => $event->getId()->toRfc4122(),
            'name' => $event->getName(),
            'type' => $event->getType()->value,
            'startsOn' => $event->getStartsAt()->format('Y-m-d'),
            'city' => $event->getVenueCity(),
            'items' => $items,
        ];
    }
}
