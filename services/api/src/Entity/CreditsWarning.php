<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One scheduled automatic send the organisation's free credits could not cover, warned about once (sc-163882). Written by `CreditsWarningChecker` alone. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'credits_warnings')]
#[ORM\UniqueConstraint(name: 'uniq_credits_warning_send', columns: ['event_id', 'message', 'sends_at'], options: ['where' => '(cleared_at IS NULL)'])]
#[ORM\Index(name: 'idx_credits_warning_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_credits_warning_event', columns: ['event_id'])]
#[ORM\Index(name: 'idx_credits_warning_open', columns: ['organisation_id'], options: ['where' => '(cleared_at IS NULL)'])]
class CreditsWarning
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\ManyToOne(targetEntity: Organisation::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Organisation $organisation;

    #[ORM\ManyToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    /** The Automatic messages row's key: `reminders` or `beforeYouCome`. */
    #[ORM\Column(type: Types::STRING, length: 20)]
    private string $message;

    /**
     * Every rule planning the send's day, so a moved date or a rule leaving the day keeps it.
     *
     * @var non-empty-list<string>
     */
    #[ORM\Column(type: Types::JSON, options: ['jsonb' => true])]
    private array $sends;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $sendsAt;

    #[ORM\Column(type: Types::INTEGER)]
    private int $credits;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $raisedAt;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $clearedAt = null;

    /** The last check could not see the send, switched off or paused, so its time passing does not spend it. */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $sendMissing = false;

    /** @param non-empty-list<string> $sends */
    public function __construct(Uuid $id, Organisation $organisation, Event $event, string $message, array $sends, DateTimeImmutable $sendsAt, int $credits, DateTimeImmutable $raisedAt)
    {
        $this->id = $id;
        $this->organisation = $organisation;
        $this->event = $event;
        $this->message = $message;
        $this->sends = $sends;
        $this->sendsAt = $sendsAt;
        $this->credits = $credits;
        $this->raisedAt = $raisedAt;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOrganisation(): Organisation
    {
        return $this->organisation;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getAutomaticMessage(): string
    {
        return $this->message;
    }

    public function getSendsAt(): DateTimeImmutable
    {
        return $this->sendsAt;
    }

    public function getCredits(): int
    {
        return $this->credits;
    }

    public function getRaisedAt(): DateTimeImmutable
    {
        return $this->raisedAt;
    }

    public function getClearedAt(): ?DateTimeImmutable
    {
        return $this->clearedAt;
    }

    public function isSendMissing(): bool
    {
        return $this->sendMissing;
    }
}
