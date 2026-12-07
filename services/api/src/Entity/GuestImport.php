<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** An import that created its guests, by its Idempotency-Key (sc-127254): the same key again within 24 hours answers as it did and creates nothing, so a host whose answer was lost can try again. */
#[ORM\Entity]
#[ORM\Table(name: 'guest_imports')]
#[ORM\UniqueConstraint(name: 'uniq_guest_import_key', columns: ['event_id', 'imported_by_id', 'idempotency_key'])]
class GuestImport
{
    public const int KEY_MAXIMUM = 255;

    public const int KEPT_HOURS = 24;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private User $importedBy;

    #[ORM\Column(type: Types::STRING, length: self::KEY_MAXIMUM)]
    private string $idempotencyKey;

    /** The request as it was sent, hashed, so the same key with other rows is told apart from a retry. */
    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $fingerprint;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $importedAt;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON)]
    private array $created;

    #[ORM\Column(type: Types::INTEGER)]
    private int $updated;

    /** @param list<string> $created */
    public function __construct(Event $event, User $importedBy, string $idempotencyKey, string $fingerprint, DateTimeImmutable $importedAt, array $created, int $updated)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->importedBy = $importedBy;
        $this->idempotencyKey = $idempotencyKey;
        $this->fingerprint = $fingerprint;
        $this->importedAt = $importedAt;
        $this->created = $created;
        $this->updated = $updated;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getFingerprint(): string
    {
        return $this->fingerprint;
    }

    public function getImportedAt(): DateTimeImmutable
    {
        return $this->importedAt;
    }

    /** @return array{created: list<string>, updated: int} */
    public function answer(): array
    {
        return ['created' => $this->created, 'updated' => $this->updated];
    }
}
