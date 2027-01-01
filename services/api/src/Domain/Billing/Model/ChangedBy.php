<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

use App\Enum\Actor;
use DateTimeImmutable;
use Symfony\Component\Uid\Uuid;

/** Who a subscription change is recorded against: a member, a member of staff, or a provider's event. */
final readonly class ChangedBy
{
    private function __construct(
        public Actor $actorType,
        public ?Uuid $actorId,
        public ?string $actorLabel,
        public ?string $reason,
        public ?DateTimeImmutable $at = null,
    ) {
    }

    public static function member(Uuid $userId): self
    {
        return new self(Actor::User, $userId, null, null);
    }

    public static function staff(string $name, string $reason): self
    {
        return new self(Actor::Agent, null, $name, $reason);
    }

    /** Soirely's own scheduled job, as `$label`, unique to the change. */
    public static function system(string $label, string $reason): self
    {
        return new self(Actor::System, null, $label, $reason);
    }

    /** A provider's event: its id is who, and the provider's time for it is when. */
    public static function provider(string $eventId, DateTimeImmutable $at): self
    {
        return new self(Actor::System, null, $eventId, null, $at);
    }

    /** The same, at `$at` where its own time is earlier. */
    public function notBefore(DateTimeImmutable $at): self
    {
        return null === $this->at || $this->at >= $at ? $this : new self($this->actorType, $this->actorId, $this->actorLabel, $this->reason, $at);
    }
}
