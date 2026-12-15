<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\RecordedDeletionKind;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A deletion, or one put back, written with the change itself and gone once the record of deletions outside the database holds it (sc-156088). Ids and times only: never a name or a contact. */
#[ORM\Entity]
#[ORM\Table(name: 'unsent_deletions')]
class UnsentDeletion
{
    /** Time-ordered: the latest entry naming a thing is how it stands. */
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    /**
     * @param non-empty-list<string> $subjectIds
     * @param ?Uuid                  $removalId  the many-guest removal they went in (sc-3776)
     */
    public function __construct(
        #[ORM\Column(type: Types::STRING, length: 20, enumType: RecordedDeletionKind::class)]
        private RecordedDeletionKind $kind,
        #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
        private array $subjectIds,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $happenedAt,
        #[ORM\Column(type: Types::BOOLEAN)]
        private bool $putBack,
        #[ORM\Column(type: 'uuid', nullable: true)]
        private ?Uuid $deletedBy = null,
        #[ORM\Column(type: 'uuid', nullable: true)]
        private ?Uuid $removalId = null,
    ) {
        $this->id = Uuid::v7();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getKind(): RecordedDeletionKind
    {
        return $this->kind;
    }

    /** @return non-empty-list<string> */
    public function getSubjectIds(): array
    {
        return $this->subjectIds;
    }

    public function getHappenedAt(): DateTimeImmutable
    {
        return $this->happenedAt;
    }

    public function isPutBack(): bool
    {
        return $this->putBack;
    }

    public function getDeletedBy(): ?Uuid
    {
        return $this->deletedBy;
    }

    public function getRemovalId(): ?Uuid
    {
        return $this->removalId;
    }
}
