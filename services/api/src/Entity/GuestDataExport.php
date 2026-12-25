<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\OrganisationExportStatus;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One guest's data, asked for by an Owner or an Admin on a guest's request and downloaded once by them (sc-30193); it holds the covered records' ids, never their contact details. */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'guest_data_exports')]
#[ORM\Index(name: 'idx_guest_data_export_asked', columns: ['organisation_id', 'asked_by_id', 'start_key'])]
#[ORM\Index(name: 'idx_guest_data_export_asked_by', columns: ['asked_by_id'])]
#[ORM\Index(name: 'idx_guest_data_export_preparing', columns: ['status'], options: ['where' => "(status = 'preparing')"])]
class GuestDataExport implements PreparedFile
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $askedBy;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $askedAt;

    /** Where the request started: a guest's id, or a keyed hash of the address or number typed, so the page it was asked from finds it again. */
    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $startKey;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $recordIds;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: OrganisationExportStatus::class)]
    private OrganisationExportStatus $status = OrganisationExportStatus::Preparing;

    #[ORM\Column(type: Types::SMALLINT, options: ['default' => 0])]
    private int $attempts = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $attemptedAt = null;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $archiveKey = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $readyAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $downloadedAt = null;

    /** Its file deleted: used, past its 24 hours, or ended by an erasure of a guest it covers. */
    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endedAt = null;

    /** @param list<string> $recordIds */
    public function __construct(Organisation $organisation, User $askedBy, DateTimeImmutable $askedAt, string $startKey, array $recordIds)
    {
        $this->id = Uuid::v7();
        $this->organisation = $organisation;
        $this->askedBy = $askedBy;
        $this->askedAt = $askedAt;
        $this->startKey = $startKey;
        $this->recordIds = $recordIds;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getAskedAt(): DateTimeImmutable
    {
        return $this->askedAt;
    }

    /** @return list<string> */
    public function getRecordIds(): array
    {
        return $this->recordIds;
    }

    public function getStatus(): OrganisationExportStatus
    {
        return $this->status;
    }

    public function isReady(): bool
    {
        return OrganisationExportStatus::Ready === $this->status && null === $this->endedAt;
    }

    public function getAttempts(): int
    {
        return $this->attempts;
    }

    public function getAttemptedAt(): ?DateTimeImmutable
    {
        return $this->attemptedAt;
    }

    public function getFileKey(): ?string
    {
        return $this->archiveKey;
    }

    public function getReadyAt(): ?DateTimeImmutable
    {
        return $this->readyAt;
    }

    public function getDownloadedAt(): ?DateTimeImmutable
    {
        return $this->downloadedAt;
    }

    public function getEndedAt(): ?DateTimeImmutable
    {
        return $this->endedAt;
    }

    public function expiresAt(): ?DateTimeImmutable
    {
        return $this->readyAt?->add(new DateInterval(self::LINK_LIFETIME));
    }

    public function isAskedBy(User $user): bool
    {
        return true === $this->askedBy?->getId()->equals($user->getId());
    }
}
