<?php

declare(strict_types=1);

namespace App\Domain\Event\Cover;

use App\Entity\EventCover;
use App\Storage\ObjectStore;
use AsyncAws\Core\Exception\Exception as StoreException;
use Doctrine\DBAL\Connection;
use ImagickException;
use Psr\Log\LoggerInterface;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;

/** The size of a cover saved before its size was kept (sc-203585), read once from its largest copy. */
final readonly class CoverMeasurer
{
    public function __construct(
        private ObjectStore $objectStore,
        private Connection $connection,
        private LoggerInterface $logger,
    ) {
    }

    /** Written past the entity manager, because a read of the event measures too and must not flush what else it holds. */
    public function measure(EventCover $cover): void
    {
        if (null !== $cover->getWidth() && null !== $cover->getHeight()) {
            return;
        }

        $photoKey = $cover->getPhotoKey();

        try {
            [$width, $height] = CoverPhotoProcessor::sizeOf($this->objectStore->readPublished(EventCoverEditor::sizeKey($photoKey, 'large')));
        } catch (ImagickException|StoreException|TransportExceptionInterface $unread) {
            $this->logger->warning('A cover could not be measured.', ['photoKey' => $photoKey, 'exception' => $unread::class]);

            return;
        }

        $cover->setSize($width, $height);
        $this->connection->executeStatement(
            'UPDATE event_covers SET width = :width, height = :height WHERE photo_key = :photoKey',
            ['width' => $width, 'height' => $height, 'photoKey' => $photoKey],
        );
    }
}
