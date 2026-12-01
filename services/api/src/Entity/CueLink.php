<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * One owner name's cue link (sc-3896). Its token is never stored: the seed it is signed from is, with the token's SHA-256 to find the row by. A replaced link keeps its row, so its page can say it no longer works; each owner name has one link not yet replaced.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'cue_links')]
#[ORM\UniqueConstraint(name: 'uniq_cue_link_token_hash', columns: ['token_hash'])]
#[ORM\UniqueConstraint(name: 'uniq_cue_link_owner', columns: ['event_id', 'owner_key'], options: ['where' => '(replaced_at IS NULL)'])]
class CueLink
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** The owner name as OwnerName::keyOf makes it, so "Tunde" and " tunde " share one link. */
    #[ORM\Column(type: Types::STRING, length: 480)]
    private string $ownerKey;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $seed;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $tokenHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $replacedAt = null;

    public function __construct(Event $event, string $ownerKey, string $seed, string $tokenHash)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->ownerKey = $ownerKey;
        $this->seed = $seed;
        $this->tokenHash = $tokenHash;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getOwnerKey(): string
    {
        return $this->ownerKey;
    }

    public function getSeed(): string
    {
        return $this->seed;
    }

    public function getTokenHash(): string
    {
        return $this->tokenHash;
    }

    public function getReplacedAt(): ?DateTimeImmutable
    {
        return $this->replacedAt;
    }

    public function setReplacedAt(DateTimeImmutable $replacedAt): void
    {
        $this->replacedAt = $replacedAt;
    }
}
