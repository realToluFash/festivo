<?php

declare(strict_types=1);

namespace App\Domain\Guest\Http;

use App\Domain\Event\Cover\EventCoverEditor;
use App\Domain\Event\Cover\WholePicture;
use App\Entity\Event;
use App\Enum\GuestPagePhase;
use App\Repository\EventCoverRepository;
use App\Storage\ObjectStore;

/** The hosts' own invitation card, for See the invitation card (sc-203585); null hides the button and the viewer. */
final readonly class GuestPageCard
{
    public function __construct(
        private EventCoverRepository $eventCoverRepository,
        private ObjectStore $objectStore,
    ) {
    }

    /** @return ?array{url: string, width: ?int, height: ?int, description: ?string, outOfDate: bool} */
    public function of(Event $event, GuestPagePhase $phase): ?array
    {
        if (GuestPagePhase::CalledOff === $phase) {
            return null;
        }

        $cover = $this->eventCoverRepository->findOneForEvent($event);

        if (null === $cover || !$cover->guestsCanOpen()) {
            return null;
        }

        return [
            'url' => $this->objectStore->publicUrl(EventCoverEditor::sizeKey($cover->getPhotoKey(), 'large')),
            'width' => $cover->getWidth(),
            'height' => $cover->getHeight(),
            'description' => $cover->getDescription(),
            'outOfDate' => WholePicture::isOutOfDate($cover),
        ];
    }
}
