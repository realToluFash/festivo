<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue;

use App\Domain\RunOfShow\Cue\Texts\CueTexts;
use App\Domain\RunOfShow\EventLinks;
use App\Entity\Event;
use App\Entity\EventLink;
use App\Enum\LinkPurpose;
use App\Http\Exception\ApiException;
use App\Repository\CueTextNumberRepository;
use App\Repository\ScheduleItemRepository;
use Psl\Vec;

/**
 * The cue links (sc-3896), one for each owner name on the event's schedule. A link belongs to the name: while no item carries it the link shows nothing, and it works again once an item carries the name again, unless it was replaced.
 */
final readonly class CueLinks
{
    public function __construct(
        private EventLinks $eventLinks,
        private ScheduleItemRepository $scheduleItemRepository,
        private CueTextNumberRepository $cueTextNumberRepository,
        private CueTexts $cueTexts,
    ) {
    }

    /**
     * By each owner's earliest item.
     *
     * @return list<array{name: string, link: EventLink}>
     */
    public function of(Event $event): array
    {
        $names = OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($event));
        $links = $this->eventLinks->of($event, LinkPurpose::Cues, Vec\map(Vec\keys($names), static fn (int|string $key): string => (string) $key));

        return Vec\map($links, static fn (EventLink $link): array => ['name' => $names[$link->getKey()], 'link' => $link]);
    }

    public function replace(Event $event, string $key): void
    {
        if (!isset(OwnerName::namesOn($this->scheduleItemRepository->findOnEvent($event))[$key])) {
            throw ApiException::notFound('access.not_found');
        }

        // The old link's numbers are erased with its texts (sc-14611): the new link starts with none, and its own count of codes.
        foreach ($this->cueTextNumberRepository->findOnEvent($event) as $number) {
            if ($number->getLink()->getKey() === $key) {
                $this->cueTexts->erase($number);
            }
        }

        $this->eventLinks->replace($event, LinkPurpose::Cues, $key);
    }
}
