<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

#[ORM\Entity]
#[ORM\Table(name: 'seating_arrangement_saves')]
#[ORM\UniqueConstraint(name: 'uniq_seating_arrangement_save', columns: ['plan_id', 'saved_by_id', 'token'])]
#[ORM\Index(name: 'idx_seating_arrangement_save_plan', columns: ['plan_id'])]
#[ORM\Index(name: 'idx_seating_arrangement_save_user', columns: ['saved_by_id'])]
class SeatingArrangementSave
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: SeatingPlan::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatingPlan $plan;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $savedBy;

    #[ORM\Column(length: 36)]
    private string $token;

    #[ORM\Column(length: 64)]
    private string $fingerprint;

    /** @var list<array{id: string, version: int}> */
    #[ORM\Column(type: Types::JSON)]
    private array $versions;

    /** @param list<array{id: string, version: int}> $versions */
    public function __construct(SeatingPlan $plan, User $savedBy, #[SensitiveParameter] string $token, string $fingerprint, array $versions)
    {
        $this->id = Uuid::v7();
        $this->plan = $plan;
        $this->savedBy = $savedBy;
        $this->token = $token;
        $this->fingerprint = $fingerprint;
        $this->versions = $versions;
    }

    public function getToken(): string
    {
        return $this->token;
    }

    public function getFingerprint(): string
    {
        return $this->fingerprint;
    }

    /** @return list<array{id: string, version: int}> */
    public function getVersions(): array
    {
        return $this->versions;
    }
}
