<?php

declare(strict_types=1);

namespace App\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use SensitiveParameter;

/** The event's reply address, `reply+{token}@` the inbound domain (sc-3976): 128 random bits, never the event's id, made the first time an email of the event needs it. */
#[ORM\Entity(readOnly: true)]
#[ORM\Table(name: 'event_reply_addresses')]
#[ORM\UniqueConstraint(name: 'uniq_event_reply_address_token', columns: ['token'])]
class EventReplyAddress
{
    #[ORM\Id]
    #[ORM\OneToOne(targetEntity: Event::class)]
    #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
    private Event $event;

    #[ORM\Column(type: Types::STRING, length: 32)]
    private string $token;

    public function __construct(Event $event, #[SensitiveParameter] string $token)
    {
        $this->event = $event;
        $this->token = $token;
    }

    public function getEvent(): Event
    {
        return $this->event;
    }

    public function getToken(): string
    {
        return $this->token;
    }
}
