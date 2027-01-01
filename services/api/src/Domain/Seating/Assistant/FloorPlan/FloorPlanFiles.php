<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\DraftingRefusal;
use App\AI\Interfaces\DraftMeterInterface;
use App\AI\Interfaces\FloorPlanFilesInterface;
use App\AI\Model\Attachment;
use App\AI\Tool\ToolScope;
use App\Entity\Event;
use App\Entity\FloorPlanUpload;
use App\Entity\User;
use App\Enum\UploadPurpose;
use App\Storage\Model\SignedUpload;
use App\Storage\ObjectStore;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\QueryBuilder;
use Psl\Iter;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Where an uploaded floor plan is kept, who may have it read, and when it is erased (sc-3996). No copy of it is made. */
final readonly class FloorPlanFiles implements FloorPlanFilesInterface
{
    /** An upload may still arrive on its signed URL this long after it was asked for, so a row erased early stays until then and the daily job deletes whatever came late. */
    private const string SIGNED_FOR = '+20 minutes';

    public function __construct(
        private ObjectStore $objectStore,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private DraftMeterInterface $draftMeter,
    ) {
    }

    /** @return array{id: Uuid, upload: SignedUpload} */
    public function signUpload(Event $event, User $by, string $contentType, int $size, string $filename, string $locale): array
    {
        if (!UploadPurpose::FloorPlan->allows($contentType)) {
            throw FloorPlanFile::refusedAs(FloorPlanFile::TYPE);
        }

        if ($size > UploadPurpose::FloorPlan->maxBytes()) {
            throw FloorPlanFile::refusedAs(FloorPlanFile::HEAVY);
        }

        $organisationId = $event->getOrganisation()->getId();
        $drafting = $this->draftMeter->drafting($organisationId);

        if (!$drafting->on) {
            throw DraftingRefusal::until($drafting->backOn(), $locale, $this->clock->now());
        }

        $signed = $this->objectStore->signUpload(UploadPurpose::FloorPlan, $contentType, $filename, $organisationId->toRfc4122());
        $upload = new FloorPlanUpload($organisationId, $event->getId(), $by->getId(), $signed->key, $contentType, $this->clock->now());
        $this->entityManager->persist($upload);
        $this->entityManager->flush();

        return ['id' => $upload->getId(), 'upload' => $signed];
    }

    public function read(ToolScope $scope, Uuid $uploadId): Attachment
    {
        $upload = $this->entityManager->find(FloorPlanUpload::class, $uploadId);

        if (null === $upload || !$upload->getUserId()->equals($scope->user->getId()) || true !== $scope->eventId?->equals($upload->getEventId()) || $upload->getEraseFrom() <= $this->clock->now()) {
            throw FloorPlanFile::refusedAs(FloorPlanFile::MISSING);
        }

        $size = $this->objectStore->uploadSize(UploadPurpose::FloorPlan, $upload->getObjectKey());

        if (null === $size) {
            throw FloorPlanFile::refusedAs(FloorPlanFile::MISSING);
        }

        if ($size > UploadPurpose::FloorPlan->maxBytes()) {
            throw FloorPlanFile::refusedAs(FloorPlanFile::HEAVY);
        }

        return FloorPlanFile::attachment($this->objectStore->readUpload(UploadPurpose::FloorPlan, $upload->getObjectKey()));
    }

    public function eraseDue(): int
    {
        return $this->erase($this->uploads()->where('u.eraseFrom <= :now')->setParameter('now', $this->clock->now(), Types::DATETIME_IMMUTABLE));
    }

    public function eraseForEvent(Uuid $eventId): int
    {
        return $this->erase($this->uploads()->where('u.eventId = :event')->setParameter('event', $eventId, 'uuid'));
    }

    public function eraseForOrganisation(Uuid $organisationId): int
    {
        return $this->erase($this->uploads()->where('u.organisationId = :organisation')->setParameter('organisation', $organisationId, 'uuid'));
    }

    public function eraseForAccount(Uuid $userId): int
    {
        return $this->erase($this->uploads()->where('u.userId = :user')->setParameter('user', $userId, 'uuid'));
    }

    private function uploads(): QueryBuilder
    {
        return $this->entityManager->createQueryBuilder()->select('u')->from(FloorPlanUpload::class, 'u');
    }

    private function erase(QueryBuilder $chosen): int
    {
        $uploads = Type\vec(Type\instance_of(FloorPlanUpload::class))->coerce($chosen->getQuery()->getResult());
        $now = $this->clock->now();

        foreach ($uploads as $upload) {
            $this->objectStore->deleteUpload(UploadPurpose::FloorPlan, $upload->getObjectKey());
            $signedUntil = $upload->getUploadedAt()->modify(self::SIGNED_FOR);

            if ($signedUntil > $now) {
                $upload->setEraseFrom($signedUntil);
            } else {
                $this->entityManager->remove($upload);
            }
        }

        $this->entityManager->flush();

        return Iter\count($uploads);
    }
}
