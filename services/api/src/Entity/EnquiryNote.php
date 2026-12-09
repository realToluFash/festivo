<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A note on an enquiry, editable by its author alone (sc-31226); What they have in mind is saved as the first one. */
#[ORM\Entity]
#[ORM\Table(name: 'enquiry_notes')]
#[ORM\Index(name: 'idx_enquiry_note_enquiry', columns: ['enquiry_id'])]
class EnquiryNote
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Enquiry::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Enquiry $enquiry;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $author;

    #[ORM\Column(type: Types::TEXT)]
    private string $text;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $writtenAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $editedAt = null;

    public function __construct(Enquiry $enquiry, User $author, string $text, DateTimeImmutable $at)
    {
        $this->id = Uuid::v7();
        $this->enquiry = $enquiry;
        $this->author = $author;
        $this->text = $text;
        $this->writtenAt = $at;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEnquiry(): Enquiry
    {
        return $this->enquiry;
    }

    public function getAuthor(): ?User
    {
        return $this->author;
    }

    public function getText(): string
    {
        return $this->text;
    }

    public function setText(string $text, DateTimeImmutable $at): void
    {
        $this->text = $text;
        $this->editedAt = $at;
    }

    public function getWrittenAt(): DateTimeImmutable
    {
        return $this->writtenAt;
    }

    public function getEditedAt(): ?DateTimeImmutable
    {
        return $this->editedAt;
    }
}
