<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\CostCategory;
use App\Enum\ShareScope;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/**
 * A link that shows an event's budget, or part of it, to somebody with no account (sc-94). Its token is stored only as its SHA-256, and rebuilt from its seed by LinkTokens when Send again shares it (sc-1300); a passphrase only as a slow hash. A revoked link keeps its row, so the organiser's list still says who made it and how often it was opened.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'budget_share_links')]
#[ORM\Index(name: 'idx_budget_share_link_event', columns: ['event_id'])]
#[ORM\Index(name: 'idx_budget_share_link_payer', columns: ['payer_id'])]
#[ORM\Index(name: 'idx_budget_share_link_created_by', columns: ['created_by_id'])]
#[ORM\UniqueConstraint(name: 'uniq_budget_share_link_token_hash', columns: ['token_hash'])]
class BudgetShareLink
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: ShareScope::class)]
    private ShareScope $scope;

    #[ORM\Column(type: Types::STRING, length: 16, nullable: true, enumType: CostCategory::class)]
    private ?CostCategory $category;

    /** Null on a payer's share once the payer is erased: the link then opens nothing. */
    #[ORM\ManyToOne(targetEntity: Payer::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?Payer $payer;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $tokenHash;

    /** Null on a link made before sc-1300, whose token can no longer be shown. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $seed;

    /** Its maker's language when it was made: the preview a chat app fetches speaks it (sc-1300). */
    #[ORM\Column(type: Types::STRING, length: 8)]
    private string $language;

    #[ORM\Column(type: Types::STRING, length: 255, nullable: true)]
    private ?string $passphraseHash;

    /** The last calendar date in the event's time zone the link opens on. */
    #[ORM\Column(type: Types::DATE_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $endsOn;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(nullable: true, onDelete: 'SET NULL')]
    private ?User $createdBy;

    #[ORM\Column(type: Types::STRING, length: 255)]
    private string $createdByName;

    #[ORM\Column(type: Types::INTEGER)]
    private int $opens = 0;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $lastOpenedAt = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $revokedAt = null;

    public function __construct(
        Event $event,
        ShareScope $scope,
        ?CostCategory $category,
        ?Payer $payer,
        #[SensitiveParameter]
        string $seed,
        string $tokenHash,
        string $language,
        #[SensitiveParameter]
        ?string $passphraseHash,
        ?DateTimeImmutable $endsOn,
        User $createdBy,
    ) {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->scope = $scope;
        $this->category = $category;
        $this->payer = $payer;
        $this->seed = $seed;
        $this->tokenHash = $tokenHash;
        $this->language = $language;
        $this->passphraseHash = $passphraseHash;
        $this->endsOn = $endsOn;
        $this->createdBy = $createdBy;
        $this->createdByName = $createdBy->getName();
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getScope(): ShareScope
    {
        return $this->scope;
    }

    public function getCategory(): ?CostCategory
    {
        return $this->category;
    }

    public function getPayer(): ?Payer
    {
        return $this->payer;
    }

    public function getTokenHash(): string
    {
        return $this->tokenHash;
    }

    public function getSeed(): ?string
    {
        return $this->seed;
    }

    public function getLanguage(): string
    {
        return $this->language;
    }

    public function getPassphraseHash(): ?string
    {
        return $this->passphraseHash;
    }

    public function getEndsOn(): ?DateTimeImmutable
    {
        return $this->endsOn;
    }

    public function getCreatedBy(): ?User
    {
        return $this->createdBy;
    }

    public function getCreatedByName(): string
    {
        return $this->createdByName;
    }

    public function getOpens(): int
    {
        return $this->opens;
    }

    public function getLastOpenedAt(): ?DateTimeImmutable
    {
        return $this->lastOpenedAt;
    }

    public function getRevokedAt(): ?DateTimeImmutable
    {
        return $this->revokedAt;
    }

    public function setRevokedAt(?DateTimeImmutable $revokedAt): void
    {
        $this->revokedAt = $revokedAt;
    }
}
