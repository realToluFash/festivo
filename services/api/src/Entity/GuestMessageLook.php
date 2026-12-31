<?php

declare(strict_types=1);

namespace App\Entity;

use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
#[ORM\Table(name: 'guest_message_looks')]
#[ORM\Index(name: 'idx_guest_message_look_guest', columns: ['guest_id'])]
class GuestMessageLook
{
    public function __construct(
        #[ORM\Id]
        #[ORM\ManyToOne(targetEntity: GuestMessage::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private GuestMessage $message,
        #[ORM\Id]
        #[ORM\ManyToOne(targetEntity: Guest::class)]
        #[ORM\JoinColumn(nullable: false, onDelete: 'CASCADE')]
        private Guest $guest,
        #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
        private DateTimeImmutable $seenAt,
    ) {
    }

    public function getMessage(): GuestMessage
    {
        return $this->message;
    }

    public function getGuest(): Guest
    {
        return $this->guest;
    }

    public function getSeenAt(): DateTimeImmutable
    {
        return $this->seenAt;
    }
}
