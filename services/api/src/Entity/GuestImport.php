<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A run of an import, kept for the life of its event (sc-3783); its Idempotency-Key only for 24 hours (sc-127254). */
#[ORM\Entity]
#[ORM\Table(name: 'guest_imports')]
#[ORM\UniqueConstraint(name: 'uniq_guest_import_key', columns: ['event_id', 'imported_by_id', 'idempotency_key'])]
class GuestImport
{
    public const int KEY_MAXIMUM = 255;

    public const int KEPT_HOURS = 24;

    public const int FILE_MAXIMUM = 255;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $importedBy;

    #[ORM\Column(type: Types::STRING, length: self::KEY_MAXIMUM, nullable: true)]
    private ?string $idempotencyKey;

    /** The request as it was sent, hashed, so the same key with other rows is told apart from a retry. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $fingerprint;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $importedAt;

    #[ORM\Column(type: Types::STRING, length: self::FILE_MAXIMUM, nullable: true)]
    private ?string $fileName;

    #[ORM\Column(type: Types::INTEGER)]
    private int $rowsRead;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON)]
    private array $created;

    #[ORM\Column(type: Types::INTEGER)]
    private int $updated;

    #[ORM\Column(type: Types::INTEGER)]
    private int $fixed;

    /** Rows dropped in Fix rows, skipped as already on the list, and kept on the device for later, together (sc-3781). */
    #[ORM\Column(type: Types::INTEGER)]
    private int $leftOut;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $reversedAt = null;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $reversedBy = null;

    /** The many-guest removal the reverse made (sc-3776), which its Undo and its erasure name. */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $removalId = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $removed = null;

    #[ORM\Column(type: Types::INTEGER, nullable: true)]
    private ?int $keptArrived = null;

    /**
     * @param array{read: int, fixed: int, leftOut: int} $counts
     * @param list<string>                               $created
     */
    public function __construct(Event $event, User $importedBy, string $idempotencyKey, string $fingerprint, DateTimeImmutable $importedAt, ?string $fileName, array $counts, array $created, int $updated)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->importedBy = $importedBy;
        $this->idempotencyKey = $idempotencyKey;
        $this->fingerprint = $fingerprint;
        $this->importedAt = $importedAt;
        $this->fileName = $fileName;
        $this->rowsRead = $counts['read'];
        $this->fixed = $counts['fixed'];
        $this->leftOut = $counts['leftOut'];
        $this->created = $created;
        $this->updated = $updated;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getImportedBy(): ?User
    {
        return $this->importedBy;
    }

    public function getFingerprint(): ?string
    {
        return $this->fingerprint;
    }

    public function getImportedAt(): DateTimeImmutable
    {
        return $this->importedAt;
    }

    public function getFileName(): ?string
    {
        return $this->fileName;
    }

    public function getRowsRead(): int
    {
        return $this->rowsRead;
    }

    /** @return list<string> */
    public function getCreated(): array
    {
        return $this->created;
    }

    public function getUpdated(): int
    {
        return $this->updated;
    }

    public function getFixed(): int
    {
        return $this->fixed;
    }

    public function getLeftOut(): int
    {
        return $this->leftOut;
    }

    public function getReversedAt(): ?DateTimeImmutable
    {
        return $this->reversedAt;
    }

    public function getReversedBy(): ?User
    {
        return $this->reversedBy;
    }

    public function getRemovalId(): ?Uuid
    {
        return $this->removalId;
    }

    public function getRemoved(): ?int
    {
        return $this->removed;
    }

    public function getKeptArrived(): ?int
    {
        return $this->keptArrived;
    }

    public function isReversed(): bool
    {
        return null !== $this->reversedAt;
    }

    public function setReversedAt(?DateTimeImmutable $reversedAt): void
    {
        $this->reversedAt = $reversedAt;
    }

    public function setReversedBy(?User $reversedBy): void
    {
        $this->reversedBy = $reversedBy;
    }

    public function setRemovalId(?Uuid $removalId): void
    {
        $this->removalId = $removalId;
    }

    public function setRemoved(?int $removed): void
    {
        $this->removed = $removed;
    }

    public function setKeptArrived(?int $keptArrived): void
    {
        $this->keptArrived = $keptArrived;
    }

    public function setIdempotencyKey(?string $idempotencyKey): void
    {
        $this->idempotencyKey = $idempotencyKey;
    }

    public function setFingerprint(?string $fingerprint): void
    {
        $this->fingerprint = $fingerprint;
    }

    /** @return array{created: list<string>, updated: int} */
    public function answer(): array
    {
        return ['created' => $this->created, 'updated' => $this->updated];
    }
}
