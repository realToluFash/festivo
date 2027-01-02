<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/**
 * Guests seated from a list (sc-214481), kept 24 hours so a save tried again after a lost answer gives the first one's moves, and its Undo, instead of seating anyone twice.
 *
 * @phpstan-type SeatRef array{kind: 'table'|'row'|'seat', id: string, seat: int}
 * @phpstan-type SavedMove array{guestId: string, from: ?SeatRef, to: ?SeatRef}
 */
#[ORM\Entity]
#[ORM\Table(name: 'seating_list_saves')]
#[ORM\UniqueConstraint(name: 'uniq_seating_list_save', columns: ['plan_id', 'saved_by_id', 'token'])]
#[ORM\Index(name: 'idx_seating_list_save_plan', columns: ['plan_id'])]
#[ORM\Index(name: 'idx_seating_list_save_user', columns: ['saved_by_id'])]
class SeatingListSave
{
    public const int KEY_MAXIMUM = 36;

    public const int KEPT_HOURS = 24;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: SeatingPlan::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private SeatingPlan $plan;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $savedBy;

    #[ORM\Column(length: self::KEY_MAXIMUM)]
    private string $token;

    #[ORM\Column(length: 64)]
    private string $fingerprint;

    /** @var list<SavedMove> */
    #[ORM\Column(type: Types::JSON)]
    private array $moves;

    #[ORM\Column(type: Types::BOOLEAN)]
    private bool $apart;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $savedAt;

    /** @param list<SavedMove> $moves */
    public function __construct(SeatingPlan $plan, User $savedBy, #[SensitiveParameter] string $token, string $fingerprint, array $moves, bool $apart, DateTimeImmutable $savedAt)
    {
        $this->id = Uuid::v7();
        $this->plan = $plan;
        $this->savedBy = $savedBy;
        $this->token = $token;
        $this->fingerprint = $fingerprint;
        $this->moves = $moves;
        $this->apart = $apart;
        $this->savedAt = $savedAt;
    }

    public function getFingerprint(): string
    {
        return $this->fingerprint;
    }

    /** @return list<SavedMove> */
    public function getMoves(): array
    {
        return $this->moves;
    }

    public function isApart(): bool
    {
        return $this->apart;
    }
}
