<?php

declare(strict_types=1);

namespace App\Entity;

use App\Doctrine\Traits\Timestampable;
use App\Enum\LinkPurpose;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/**
 * An event's replaceable no-sign-in link, one for each key of its purpose: a place for a room screen (sc-3897), an owner name for cues (sc-3896), and only the empty one for the crew (sc-212706). Its token is never stored: the seed it is signed from is, with the token's SHA-256 to find the row by. A replaced link keeps its row, so its page can say it no longer works; each key has one link not yet replaced.
 */
#[ORM\Entity]
#[ORM\HasLifecycleCallbacks]
#[ORM\Table(name: 'event_links')]
#[ORM\UniqueConstraint(name: 'uniq_event_link_token_hash', columns: ['token_hash'])]
#[ORM\UniqueConstraint(name: 'uniq_event_link_key', columns: ['event_id', 'purpose', 'link_key'], options: ['where' => '(replaced_at IS NULL)'])]
class EventLink
{
    use Timestampable;

    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 16, enumType: LinkPurpose::class)]
    private LinkPurpose $purpose;

    /** A place as stored, empty for Main; an owner name as OwnerName::keyOf makes it; or empty for the crew. */
    #[ORM\Column(name: 'link_key', type: Types::STRING, length: 480)]
    private string $key;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $seed;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $tokenHash;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $replacedAt = null;

    public function __construct(Event $event, LinkPurpose $purpose, string $key, string $seed, string $tokenHash)
    {
        $this->id = Uuid::v7();
        $this->event = $event;
        $this->purpose = $purpose;
        $this->key = $key;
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

    public function getPurpose(): LinkPurpose
    {
        return $this->purpose;
    }

    public function getKey(): string
    {
        return $this->key;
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
