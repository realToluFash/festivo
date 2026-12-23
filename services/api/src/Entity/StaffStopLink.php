<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** A staff stop link (sc-77904): an organisation and the number a staff text went to, kept as its keyed hash, so it outlives the roster entry, its number and its link. One per organisation and number. Written by `StaffStopLinks` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'staff_stop_links')]
#[ORM\UniqueConstraint(name: 'uniq_staff_stop_links_number', columns: ['organisation_id', 'address_hash'])]
class StaffStopLink
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $addressHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $createdAt;

    public function __construct(Uuid $id, Organisation $organisation, string $addressHash, DateTimeImmutable $createdAt)
    {
        $this->id = $id;
        $this->organisation = $organisation;
        $this->addressHash = $addressHash;
        $this->createdAt = $createdAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getAddressHash(): string
    {
        return $this->addressHash;
    }

    public function getCreatedAt(): DateTimeImmutable
    {
        return $this->createdAt;
    }
}
