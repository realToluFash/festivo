<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A floor plan somebody uploaded for the assistant to read (sc-3996). Its ids are bare, as on an interaction: the row outlives its event until the file it names is erased. */
#[ORM\Entity]
#[ORM\Table(name: 'floor_plan_uploads')]
#[ORM\Index(name: 'idx_floor_plan_upload_erase', columns: ['erase_from'])]
#[ORM\Index(name: 'idx_floor_plan_upload_event', columns: ['event_id'])]
#[ORM\Index(name: 'idx_floor_plan_upload_organisation', columns: ['organisation_id'])]
class FloorPlanUpload
{
    public const string KEPT_FOR = '+30 days';

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: 'uuid')]
    private Uuid $organisationId;

    #[ORM\Column(type: 'uuid')]
    private Uuid $eventId;

    #[ORM\Column(type: 'uuid')]
    private Uuid $userId;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $objectKey;

    #[ORM\Column(type: Types::STRING, length: 40)]
    private string $contentType;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $uploadedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $eraseFrom;

    public function __construct(Uuid $organisationId, Uuid $eventId, Uuid $userId, string $objectKey, string $contentType, DateTimeImmutable $uploadedAt)
    {
        $this->id = Uuid::v7();
        $this->organisationId = $organisationId;
        $this->eventId = $eventId;
        $this->userId = $userId;
        $this->objectKey = $objectKey;
        $this->contentType = $contentType;
        $this->uploadedAt = $uploadedAt;
        $this->eraseFrom = $uploadedAt->modify(self::KEPT_FOR);
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisationId(): Uuid
    {
        return $this->organisationId;
    }

    public function getEventId(): Uuid
    {
        return $this->eventId;
    }

    public function getUserId(): Uuid
    {
        return $this->userId;
    }

    public function getObjectKey(): string
    {
        return $this->objectKey;
    }

    public function getContentType(): string
    {
        return $this->contentType;
    }

    public function getUploadedAt(): DateTimeImmutable
    {
        return $this->uploadedAt;
    }

    public function getEraseFrom(): DateTimeImmutable
    {
        return $this->eraseFrom;
    }

    public function setEraseFrom(DateTimeImmutable $eraseFrom): void
    {
        $this->eraseFrom = $eraseFrom;
    }
}
